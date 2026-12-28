import type { EpisodeInfo, MediaDetails, MediaKind, MediaSummary, ReleaseNote } from "@/lib/types";
import { env } from "../env";
import { AppError } from "../errors";
import { getKeys } from "../keys";
import { fetchJson } from "../net";
import { cached } from "../redis";

const IMG = "https://image.tmdb.org/t/p";
const img = (path: string | null | undefined, size: string) => (path ? `${IMG}/${size}${path}` : null);

/** TMDB genre ids are stable, documented constants shared by movies and TV. */
export const GENRES: Record<number, string> = {
  28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime", 99: "Documentary", 18: "Drama",
  10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance",
  878: "Science Fiction", 10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
  10759: "Action & Adventure", 10762: "Kids", 10763: "News", 10764: "Reality", 10765: "Sci-Fi & Fantasy",
  10766: "Soap", 10767: "Talk", 10768: "War & Politics",
};

/* eslint-disable @typescript-eslint/no-explicit-any -- raw provider payloads are mapped here and nowhere else */
type Raw = any;

export function toSummary(r: Raw, type: MediaKind): MediaSummary {
  const date: string | null = (type === "movie" ? r.release_date : r.first_air_date) || null;
  const genres: string[] = r.genres?.map((g: Raw) => g.name) ?? (r.genre_ids ?? []).map((g: number) => GENRES[g]).filter(Boolean);
  return {
    id: `${type}:${r.id}`,
    type,
    tmdbId: r.id,
    tvdbId: r.external_ids?.tvdb_id ?? null,
    imdbId: r.external_ids?.imdb_id || r.imdb_id || null,
    title: r.title ?? r.name ?? "Untitled",
    originalTitle: r.original_title ?? r.original_name ?? "",
    altTitles: [],
    overview: r.overview ?? "",
    releaseDate: date,
    year: date ? Number(date.slice(0, 4)) : null,
    poster: img(r.poster_path, "w342"),
    backdrop: img(r.backdrop_path, "w1280"),
    genres,
    originalLanguage: r.original_language ?? null,
    countries: r.origin_country?.length ? r.origin_country : (r.production_countries ?? []).map((c: Raw) => c.iso_3166_1),
    popularity: r.popularity ?? 0,
    rating: r.vote_count ? Math.round(r.vote_average * 10) / 10 : null,
    votes: r.vote_count ?? 0,
  };
}

function toReleases(r: Raw): ReleaseNote[] {
  const out: ReleaseNote[] = [];
  for (const c of r.release_dates?.results ?? [])
    for (const d of c.release_dates ?? [])
      // TMDB release types: 4 = digital, 5 = physical
      if (d.type === 4 || d.type === 5)
        out.push({ country: c.iso_3166_1, kind: d.type === 4 ? "digital" : "physical", date: d.release_date?.slice(0, 10) ?? "", note: d.note ?? "" });
  return out;
}

export type TmdbDetails = Omit<MediaDetails, "tvdbGenres" | "imdbRating" | "anilist" | "mal" | "warnings">;

export function toDetails(r: Raw, type: MediaKind): TmdbDetails {
  const alt: string[] = (r.alternative_titles?.titles ?? r.alternative_titles?.results ?? []).map((t: Raw) => t.title);
  const wanted = ["Director", "Writer", "Screenplay", "Original Music Composer", "Director of Photography"];
  return {
    ...toSummary(r, type),
    poster: img(r.poster_path, "w500"),
    altTitles: [...new Set(alt)],
    tagline: r.tagline ?? "",
    status: r.status ?? "",
    runtime: r.runtime || r.episode_run_time?.[0] || r.last_episode_to_air?.runtime || null,
    studios: (r.production_companies ?? []).map((c: Raw) => c.name),
    studioCountries: [...new Set<string>((r.production_companies ?? []).map((c: Raw) => c.origin_country).filter(Boolean))],
    networks: (r.networks ?? []).map((n: Raw) => n.name),
    keywords: (r.keywords?.keywords ?? r.keywords?.results ?? []).map((k: Raw) => k.name),
    cast: (r.credits?.cast ?? []).slice(0, 18).map((c: Raw) => ({ name: c.name, role: c.character ?? "", photo: img(c.profile_path, "w185") })),
    crew: [
      ...(r.created_by ?? []).map((c: Raw) => ({ name: c.name, job: "Creator" })),
      ...(r.credits?.crew ?? []).filter((c: Raw) => wanted.includes(c.job)).map((c: Raw) => ({ name: c.name, job: c.job })),
    ].slice(0, 10),
    seasons: (r.seasons ?? []).map((s: Raw) => ({
      number: s.season_number, name: s.name, episodes: s.episode_count ?? 0, airDate: s.air_date ?? null, poster: img(s.poster_path, "w185"),
    })),
    releases: toReleases(r),
  };
}

export const NO_TMDB_KEY = "No TMDB key is set. An administrator can add one under Administration, API keys.";

export class TMDBProvider {
  readonly name = "TMDB";
  enabled = async () => Boolean((await getKeys()).TMDB_API_KEY);

  private async get(path: string, params: Record<string, string | number | undefined> = {}, ttl = 3600): Promise<Raw> {
    const token = (await getKeys()).TMDB_API_KEY;
    if (!token) throw new AppError(503, "tmdb_missing", NO_TMDB_KEY);
    const q = new URLSearchParams({ include_adult: "false" });
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
    return cached(`tmdb:${path}?${q}`, ttl, () => this.call(path, q, token));
  }

  private call(path: string, params: URLSearchParams, token: string): Promise<Raw> {
    // TMDB issues two credential types: a short v3 key (query parameter) and a long v4 token (bearer).
    const bearer = token.startsWith("eyJ");
    const q = new URLSearchParams(params);
    if (!bearer) q.set("api_key", token);
    return fetchJson(`${env().TMDB_BASE_URL}${path}?${q}`, {
      service: this.name,
      headers: bearer ? { authorization: `Bearer ${token}` } : {},
      errorMessage: (b: Raw) => b?.status_message,
    });
  }

  /** Throws when TMDB does not accept the key. */
  check = (key: string) => this.call("/configuration", new URLSearchParams(), key);

  async search(type: MediaKind, query: string, opts: { page?: number; year?: number } = {}): Promise<MediaSummary[]> {
    const r = await this.get(`/search/${type}`, {
      query,
      page: opts.page ?? 1,
      [type === "movie" ? "year" : "first_air_date_year"]: opts.year,
    });
    return (r.results ?? []).map((x: Raw) => toSummary(x, type));
  }

  async details(type: MediaKind, id: number): Promise<TmdbDetails> {
    const extra = type === "movie" ? "release_dates" : "content_ratings";
    const r = await this.get(`/${type}/${id}`, { append_to_response: `external_ids,alternative_titles,credits,keywords,${extra}` });
    return toDetails(r, type);
  }

  async season(tvId: number, season: number): Promise<EpisodeInfo[]> {
    const r = await this.get(`/tv/${tvId}/season/${season}`);
    return (r.episodes ?? []).map((e: Raw) => ({
      number: e.episode_number, name: e.name ?? "", overview: e.overview ?? "", airDate: e.air_date ?? null,
      runtime: e.runtime ?? null, still: img(e.still_path, "w300"),
    }));
  }

  /** Lists such as /movie/popular or /discover/tv. */
  async list(type: MediaKind, path: string, params: Record<string, string | number | undefined> = {}, ttl = 6 * 3600): Promise<MediaSummary[]> {
    const r = await this.get(path, params, ttl);
    return (r.results ?? []).map((x: Raw) => toSummary(x, type));
  }

  async findByTvdb(tvdbId: number): Promise<MediaSummary | null> {
    const r = await this.get(`/find/${tvdbId}`, { external_source: "tvdb_id" }, 7 * 86400);
    return r.tv_results?.[0] ? toSummary(r.tv_results[0], "tv") : null;
  }
}

export const tmdb = new TMDBProvider();
