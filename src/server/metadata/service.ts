import type { Media, Prisma } from "@/generated/prisma/client";
import {
  ACTIVE_STATUSES,
  type AniListMatch,
  type AnimeClassification,
  type LibraryState,
  type MediaDetails,
  type MediaKind,
  type MediaSummary,
  type SearchResult,
  type StatusName,
} from "@/lib/types";
import { classifyAnime } from "../anime/engine";
import { connect, listInstances } from "../arr/instances";
import { RadarrService } from "../arr/client";
import { db } from "../db";
import { AppError, messageOf, UpstreamError } from "../errors";
import { cached } from "../redis";
import { anilist, matchAniList } from "./anilist";
import { NO_TMDB_KEY } from "./tmdb";
import { imdb } from "./imdb";
import { mal } from "./mal";
import { acronyms, normalize, titleScore } from "./text";
import { tmdb } from "./tmdb";
import { tvdb } from "./tvdb";

const json = (v: unknown) => v as Prisma.InputJsonValue;
export const dbType = (k: MediaKind) => (k === "movie" ? "MOVIE" : "TV") as "MOVIE" | "TV";

export function parseMediaId(id: string): { type: MediaKind; tmdbId: number } {
  const m = /^(movie|tv):(\d{1,9})$/.exec(id);
  if (!m) throw new AppError(400, "bad_media_id", "Invalid media id.");
  return { type: m[1] as MediaKind, tmdbId: Number(m[2]) };
}

/** Stores titles for the local fuzzy index and keeps one row per work. */
export async function rememberMedia(items: MediaSummary[]) {
  if (!items.length) return;
  await db.media.createMany({
    data: items.map((m) => ({
      id: m.id, type: dbType(m.type), tmdbId: m.tmdbId, tvdbId: m.tvdbId, imdbId: m.imdbId, title: m.title, year: m.year, summary: json(m),
    })),
    skipDuplicates: true,
  });
  const titles = items.flatMap((m) => {
    const names = [m.title, m.originalTitle, ...m.altTitles];
    return [...new Set([...names.map(normalize), ...names.slice(0, 2).flatMap(acronyms)])]
      .filter((t) => t && t.length <= 200)
      .slice(0, 60)
      .map((normalized) => ({ mediaId: m.id, normalized }));
  });
  await db.mediaTitle.createMany({ data: titles, skipDuplicates: true });
}

/** Typo-tolerant lookup over every title seen so far. */
async function searchLocal(q: string): Promise<{ media: MediaSummary; score: number }[]> {
  const rows = await db.$queryRaw<{ summary: MediaSummary; score: number }[]>`
    SELECT m.summary, t.score FROM (
      SELECT "mediaId", max(similarity(normalized, ${q}))::float8 AS score
      FROM "MediaTitle" WHERE normalized % ${q}
      GROUP BY "mediaId" ORDER BY score DESC LIMIT 10
    ) t JOIN "Media" m ON m.id = t."mediaId" ORDER BY t.score DESC`;
  return rows.map((r) => ({ media: r.summary, score: r.score }));
}

/** Last resort for typos: Radarr and Sonarr's own fuzzy title lookup. */
async function searchArr(q: string): Promise<string[]> {
  const usable = (await listInstances()).filter((i) => i.enabled && i.apiKeyEnc && i.url);
  const pick = [usable.find((i) => i.id.startsWith("radarr")), usable.find((i) => i.id.startsWith("sonarr"))];
  const lists = await Promise.allSettled(
    pick.filter((i) => i !== undefined).map(async (i) => {
      const c = connect(i);
      const type = c instanceof RadarrService ? "movie" : "tv";
      const rows = (await c.lookupTerm(q)) as { tmdbId?: number }[];
      return rows.slice(0, 5).flatMap((r) => (r.tmdbId ? [`${type}:${r.tmdbId}`] : []));
    }),
  );
  return lists.flatMap((l) => (l.status === "fulfilled" ? l.value : []));
}

interface BaseSearch {
  items: MediaSummary[];
  anilist: Record<string, AniListMatch>;
  warnings: string[];
}

/** Queries every provider and merges on the TMDB id, so one work appears exactly once. */
async function searchProviders(query: string, page: number): Promise<BaseSearch> {
  const q = normalize(query);
  const first = page === 1;
  const warnings: string[] = [];
  const settle = async <T>(name: string, on: boolean, run: () => Promise<T[]>): Promise<T[]> => {
    if (!on) return [];
    try {
      return await run();
    } catch (e) {
      if (e instanceof UpstreamError && e.kind === "not_found") return []; // an answer, not an outage
      warnings.push(messageOf(e));
      console.warn(`[search] ${name}:`, messageOf(e));
      return [];
    }
  };
  if (!(await tmdb.enabled())) throw new AppError(503, "tmdb_missing", NO_TMDB_KEY);
  const useTvdb = first && (await tvdb.enabled());

  const [movies, shows, tvdbHits, aniHits, local] = await Promise.all([
    settle("tmdb", true, () => tmdb.search("movie", query, { page })),
    settle("tmdb", true, () => tmdb.search("tv", query, { page })),
    settle("tvdb", useTvdb, () => tvdb.search(query)),
    settle("anilist", first && q.length >= 3, () => anilist.search(query)),
    settle("local", first && q.length >= 3, () => searchLocal(q)),
  ]);

  const map = new Map<string, MediaSummary>();
  const put = (m: MediaSummary, alt: string[] = []) => {
    const e = map.get(m.id);
    if (e) e.altTitles = [...new Set([...e.altTitles, ...m.altTitles, ...alt])];
    else map.set(m.id, { ...m, altTitles: [...new Set([...m.altTitles, ...alt])] });
    return map.get(m.id)!;
  };
  for (const m of [...movies, ...shows]) put(m);

  // TVDB: enrich what TMDB found, and add works it only matched by alias.
  const missing: string[] = [];
  for (const h of tvdbHits) {
    if (!h.tmdbId) continue;
    const id = `${h.type}:${h.tmdbId}`;
    const e = map.get(id);
    if (e) {
      put(e, h.aliases);
      if (h.type === "tv") e.tvdbId ??= h.tvdbId;
    } else if (missing.length < 4 && Math.max(...[h.title, ...h.aliases].map((t) => titleScore(q, normalize(t)))) > 0.5) missing.push(id);
  }

  // AniList: resolves abbreviations and romaji, then maps each hit onto a TMDB work.
  const aniMap: Record<string, AniListMatch> = {};
  const unresolved: AniListMatch[] = [];
  for (const a of aniHits) {
    const m = [...map.values()].find((x) => x.genres.includes("Animation") && matchAniList(x, [a]));
    if (m) {
      aniMap[m.id] ??= a;
      put(m, [...a.titles, ...a.synonyms]);
    } else if (Math.max(...[...a.titles, ...a.synonyms].map((t) => titleScore(q, normalize(t)))) >= 0.7) unresolved.push(a);
  }
  await Promise.all(
    unresolved.slice(0, 4).map(async (a) => {
      const type: MediaKind = a.format === "MOVIE" ? "movie" : "tv";
      for (const title of a.titles.slice(0, 2)) {
        const found = await settle("tmdb", true, () => tmdb.search(type, title, { year: a.year ?? undefined }));
        const m = found.find((x) => x.genres.includes("Animation") && matchAniList(x, [a]));
        if (m) {
          put(m, [...a.titles, ...a.synonyms]);
          aniMap[m.id] ??= a;
          return;
        }
      }
    }),
  );

  for (const l of local) if (!map.has(l.media.id)) put(l.media);
  const bestSoFar = Math.max(0, ...[...map.values()].map((m) => relevance(q, m)));
  if (first && (map.size < 3 || bestSoFar < 0.45) && q.length >= 4) missing.push(...(await searchArr(query)));

  await Promise.all(
    [...new Set(missing)].filter((id) => !map.has(id)).slice(0, 8).map(async (id) => {
      const { type, tmdbId } = parseMediaId(id);
      const d = await settle("tmdb", true, async () => [await tmdb.details(type, tmdbId)]);
      if (d[0]) put(summaryOf(d[0]));
    }),
  );

  const items = [...map.values()].sort((a, b) => rankScore(q, b) - rankScore(q, a));
  if (!items.length && warnings.length) throw new AppError(502, "search_failed", `Search is unavailable. ${warnings[0]}`);
  await rememberMedia(items);
  return { items, anilist: aniMap, warnings: [...new Set(warnings)] };
}

const relevance = (q: string, m: MediaSummary) =>
  Math.max(...[m.title, m.originalTitle, ...m.altTitles].map((t) => titleScore(q, normalize(t))));
/** Title match dominates; popularity separates equally good matches. */
const rankScore = (q: string, m: MediaSummary) =>
  relevance(q, m) + Math.min(0.25, Math.log10(1 + m.popularity) / 10) + Math.min(0.15, Math.log10(1 + m.votes) / 30);

export function summaryOf(d: MediaSummary): MediaSummary {
  const { id, type, tmdbId, tvdbId, imdbId, title, originalTitle, altTitles, overview, releaseDate, year, poster, backdrop, genres, originalLanguage, countries, popularity, rating, votes } = d;
  return { id, type, tmdbId, tvdbId, imdbId, title, originalTitle, altTitles, overview, releaseDate, year, poster, backdrop, genres, originalLanguage, countries, popularity, rating, votes };
}

/** Classification for display: stored full result if there is one, otherwise a quick one from summary data. */
export function classificationFor(m: MediaSummary, row: Media | undefined, ani?: AniListMatch, library?: LibraryState[]): AnimeClassification {
  if (row?.animeFull && row.animeLevel && row.animeOverride === null)
    return {
      level: row.animeLevel, score: row.animeScore ?? 0, signals: row.animeSignals as unknown as AnimeClassification["signals"],
      overridden: false, isAnime: row.animeLevel === "DEFINITELY" || row.animeLevel === "LIKELY",
    };
  return classifyAnime({ media: m, anilist: ani, override: row?.animeOverride, library: libraryKind(library) });
}

const libraryKind = (l?: LibraryState[]) => (!l?.length ? null : l.some((x) => x.instanceId.endsWith("-anime")) ? "anime" : "regular");

/** Library entries per media id, matched on TMDB or TVDB id across all instances. */
export async function libraryFor(items: { id: string; type: MediaKind; tmdbId: number; tvdbId: number | null }[]): Promise<Map<string, LibraryState[]>> {
  const out = new Map<string, LibraryState[]>();
  if (!items.length) return out;
  const tvdbIds = items.flatMap((m) => (m.type === "tv" && m.tvdbId ? [m.tvdbId] : []));
  const ids = (k: MediaKind) => items.filter((m) => m.type === k).map((m) => m.tmdbId);
  const rows = await db.libraryItem.findMany({
    where: {
      OR: [{ type: "MOVIE", tmdbId: { in: ids("movie") } }, { type: "TV", tmdbId: { in: ids("tv") } }, { type: "TV", tvdbId: { in: tvdbIds } }],
    },
    include: { instance: { select: { name: true } } },
  });
  for (const m of items) {
    const hits = rows.filter((r) => r.type === dbType(m.type) && (r.tmdbId === m.tmdbId || (m.type === "tv" && m.tvdbId !== null && r.tvdbId === m.tvdbId)));
    if (hits.length)
      out.set(m.id, hits.map((r) => ({ instanceId: r.instanceId, instanceName: r.instance.name, hasFile: r.hasFile, percent: r.percent, quality: r.quality })));
  }
  return out;
}

export async function decorate(items: MediaSummary[], ani: Record<string, AniListMatch> = {}): Promise<SearchResult[]> {
  const ids = items.map((m) => m.id);
  const [rows, requests] = await Promise.all([
    db.media.findMany({ where: { id: { in: ids } }, omit: { details: true } }),
    db.request.findMany({
      where: { mediaId: { in: ids }, status: { in: [...ACTIVE_STATUSES, "FAILED"] } },
      select: { id: true, status: true, mediaId: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r as Media]));
  const withIds = items.map((m) => ({ ...m, tvdbId: m.tvdbId ?? byId.get(m.id)?.tvdbId ?? null }));
  const library = await libraryFor(withIds);
  const requestBy = new Map(requests.map((r) => [r.mediaId, { id: r.id, status: r.status as StatusName }]));
  return withIds.map((m) => {
    const lib = library.get(m.id) ?? [];
    return { ...m, anime: classificationFor(m, byId.get(m.id), ani[m.id], lib), library: lib, request: requestBy.get(m.id) ?? null };
  });
}

export interface SearchFilters {
  q: string;
  page: number;
  type?: MediaKind;
  anime?: "anime" | "regular";
  year?: number;
  genre?: string;
  language?: string;
  status?: "available" | "requested" | "missing";
}

export async function search(f: SearchFilters): Promise<{ results: SearchResult[]; warnings: string[]; hasMore: boolean }> {
  const query = f.q.trim();
  const base: BaseSearch = query
    ? await cached(`search:${normalize(query)}:${f.page}`, 900, () => searchProviders(query, f.page))
    : { items: await browse(f), anilist: {}, warnings: [] };
  const results = (await decorate(base.items, base.anilist)).filter(
    (r) =>
      (!f.type || r.type === f.type) &&
      (!f.anime || r.anime.isAnime === (f.anime === "anime")) &&
      (!f.year || r.year === f.year) &&
      (!f.genre || r.genres.some((g) => g.toLowerCase().includes(f.genre!.toLowerCase()))) &&
      (!f.language || r.originalLanguage === f.language) &&
      (!f.status ||
        (f.status === "available" ? r.library.some((l) => l.hasFile) : f.status === "requested" ? r.request !== null : !r.library.length && !r.request)),
  );
  return { results, warnings: base.warnings, hasMore: base.items.length >= 20 && f.page < 20 };
}

/** Browsing by filters alone, without a query. */
async function browse(f: SearchFilters): Promise<MediaSummary[]> {
  const kinds: MediaKind[] = f.type ? [f.type] : ["movie", "tv"];
  const lists = await Promise.all(
    kinds.map((k) =>
      tmdb.list(k, `/discover/${k}`, {
        page: f.page,
        sort_by: "popularity.desc",
        "vote_count.gte": 20,
        with_genres: f.anime === "anime" ? 16 : undefined,
        with_original_language: f.language ?? (f.anime === "anime" ? "ja" : undefined),
        [k === "movie" ? "primary_release_year" : "first_air_date_year"]: f.year,
      }),
    ),
  );
  const items = lists.flat().sort((a, b) => b.popularity - a.popularity);
  await rememberMedia(items);
  return items;
}

const DETAILS_TTL = 24 * 3600_000;

/** Full details from every provider. Serves the stored copy when providers are down. */
export async function getDetails(id: string, opts: { force?: boolean } = {}): Promise<{ media: MediaDetails; row: Media; anime: AnimeClassification }> {
  const { type, tmdbId } = parseMediaId(id);
  const row = await db.media.findUnique({ where: { id } });
  if (row?.details && row.detailsAt && !opts.force && Date.now() - row.detailsAt.getTime() < DETAILS_TTL) {
    const media = row.details as unknown as MediaDetails;
    return { media, row, anime: classificationFor(media, row) };
  }
  try {
    return await refreshDetails(type, tmdbId, row);
  } catch (e) {
    if (!row?.details) throw e;
    const media = { ...(row.details as unknown as MediaDetails), warnings: [`Showing saved data. ${messageOf(e)}`] };
    return { media, row, anime: classificationFor(media, row) };
  }
}

async function refreshDetails(type: MediaKind, tmdbId: number, old: Media | null) {
  const warnings: string[] = [];
  const attempt = async <T>(run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (e) {
      warnings.push(messageOf(e));
      return null;
    }
  };
  const base = await tmdb.details(type, tmdbId);
  const useTvdb = type === "tv" && (await tvdb.enabled());
  if (useTvdb && !base.tvdbId)
    base.tvdbId = (await attempt(() => tvdb.search(base.title)))?.find((h) => h.type === "tv" && h.tmdbId === tmdbId)?.tvdbId ?? null;

  const maybeAnime = base.genres.includes("Animation") || !base.genres.length;
  const [tv, rating, ani] = await Promise.all([
    useTvdb && base.tvdbId ? attempt(() => tvdb.series(base.tvdbId!)) : null,
    attempt(() => imdb.rating(base.imdbId)),
    maybeAnime
      ? attempt(async () => {
          const direct = matchAniList(base, await anilist.search(base.title));
          return direct ?? (base.originalTitle !== base.title ? matchAniList(base, await anilist.search(base.originalTitle)) : null);
        })
      : null,
  ]);
  const malInfo = ani?.malId ? ((await mal.enabled()) ? await attempt(() => mal.byId(ani.malId!)) : { id: ani.malId, score: null }) : null;

  const media: MediaDetails = {
    ...base,
    altTitles: [...new Set([...base.altTitles, ...(tv?.aliases ?? []), ...(ani ? [...ani.titles, ...ani.synonyms] : [])])],
    tvdbGenres: tv?.genres ?? [],
    imdbRating: rating,
    anilist: ani,
    mal: malInfo,
    warnings,
  };
  const library = (await libraryFor([media])).get(media.id);
  const auto = classifyAnime({
    media, studios: [...media.studios, ...(ani?.studios ?? [])], studioCountries: media.studioCountries, keywords: media.keywords,
    tvdbGenres: media.tvdbGenres, anilist: ani, malListed: Boolean(malInfo), library: libraryKind(library),
  });
  const data = {
    tvdbId: media.tvdbId, imdbId: media.imdbId, title: media.title, year: media.year,
    summary: json({ ...summaryOf(media), poster: media.poster?.replace("/w500/", "/w342/") ?? null }), details: json(media),
    // A failed provider means a possibly incomplete classification, so refresh again soon.
    detailsAt: warnings.length ? new Date(Date.now() - DETAILS_TTL + 10 * 60_000) : new Date(),
    animeLevel: auto.level, animeScore: auto.score, animeSignals: json(auto.signals), animeFull: true,
  };
  await rememberMedia([media]);
  const row = await db.media.update({ where: { id: media.id }, data });
  void old;
  return { media, row, anime: classificationFor(media, row) };
}

/** Seeds the fuzzy index with well-known titles, so typos work from day one. */
export async function seedTitleIndex(pages = 15): Promise<number> {
  let n = 0;
  const lists: [MediaKind, string, Record<string, string | number>][] = [
    ["movie", "/movie/popular", {}], ["movie", "/movie/top_rated", {}],
    ["tv", "/tv/popular", {}], ["tv", "/tv/top_rated", {}],
    ["tv", "/discover/tv", { with_genres: 16, with_original_language: "ja", sort_by: "popularity.desc" }],
    ["movie", "/discover/movie", { with_genres: 16, with_original_language: "ja", sort_by: "popularity.desc" }],
  ];
  for (const [type, path, params] of lists)
    for (let page = 1; page <= pages; page++) {
      const items = await tmdb.list(type, path, { ...params, page }, 3600);
      await rememberMedia(items);
      n += items.length;
      if (items.length < 20) break;
    }
  return n;
}
