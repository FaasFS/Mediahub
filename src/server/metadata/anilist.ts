import type { AniListMatch, MediaKind } from "@/lib/types";
import { env } from "../env";
import { messageOf, UpstreamError } from "../errors";
import { getKeys } from "../keys";
import { fetchJson } from "../net";
import { cached, hit } from "../redis";
import { normalize, titleScore } from "./text";

const QUERY = `query ($s: String) {
  Page(perPage: 10) {
    media(search: $s, type: ANIME, sort: SEARCH_MATCH) {
      id idMal title { romaji english native } synonyms format startDate { year }
      countryOfOrigin averageScore source studios { nodes { name isAnimationStudio } }
    }
  }
}`;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

const MOVIE_FORMATS = ["MOVIE", "SPECIAL", "OVA", "ONA"];
const TV_FORMATS = ["TV", "TV_SHORT", "ONA", "OVA", "SPECIAL"];

/** Official public AniList GraphQL API. Needs no key; an access token is optional. */
export class AniListProvider {
  readonly name = "AniList";

  private query(query: string, variables: object, token?: string): Promise<Raw> {
    return fetchJson<Raw>(env().ANILIST_URL, {
      service: this.name,
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: { query, variables },
      timeoutMs: 7000,
      errorMessage: (b: Raw) => b?.errors?.[0]?.message,
    });
  }

  /** Throws when AniList does not accept the token. */
  async check(token?: string): Promise<string> {
    if (token) return `Signed in to AniList as ${(await this.query("{ Viewer { name } }", {}, token)).data.Viewer.name}.`;
    await this.query("{ Media(id: 1) { id } }", {});
    return "AniList is reachable. It works without a token.";
  }

  async search(query: string): Promise<AniListMatch[]> {
    return cached(`anilist:${normalize(query)}`, 24 * 3600, async () => {
      // AniList has run at a reduced 30 requests/minute; stay below it across all processes.
      if ((await hit("anilist", 60)) > 25) throw new UpstreamError(this.name, "rate_limited", "local rate limit reached.");
      const token = (await getKeys()).ANILIST_TOKEN;
      const r = await this.query(QUERY, { s: query }, token).catch((e) => {
        // AniList refuses even public searches when the token is bad or expired, so go on without it.
        if (!token || !(e instanceof UpstreamError && (e.kind === "auth" || /token/i.test(e.message)))) throw e;
        console.warn(`[anilist] continuing without the saved token. ${messageOf(e)}`);
        return this.query(QUERY, { s: query });
      });
      return (r?.data?.Page?.media ?? []).map(
        (m: Raw): AniListMatch => ({
          id: m.id,
          malId: m.idMal,
          titles: [m.title.english, m.title.romaji, m.title.native].filter(Boolean),
          synonyms: m.synonyms ?? [],
          format: m.format,
          year: m.startDate?.year ?? null,
          country: m.countryOfOrigin,
          studios: (m.studios?.nodes ?? []).filter((s: Raw) => s.isAnimationStudio).map((s: Raw) => s.name),
          score: m.averageScore,
          source: m.source,
        }),
      );
    });
  }
}

/**
 * Picks the AniList entry that is really the same work. Name alone is not enough: a live-action
 * adaptation shares its title with the anime, so year and format must agree as well.
 */
export function matchAniList(
  target: { type: MediaKind; title: string; originalTitle: string; altTitles?: string[]; year: number | null },
  entries: AniListMatch[],
): AniListMatch | null {
  const names = [target.title, target.originalTitle, ...(target.altTitles ?? [])].map(normalize).filter(Boolean);
  let best: { e: AniListMatch; s: number } | null = null;
  for (const e of entries) {
    if (!target.year || !e.year || Math.abs(target.year - e.year) > 1) continue;
    if (e.format && !(target.type === "movie" ? MOVIE_FORMATS : TV_FORMATS).includes(e.format)) continue;
    let s = 0;
    for (const t of [...e.titles, ...e.synonyms].map(normalize)) for (const n of names) s = Math.max(s, titleScore(n, t));
    if (target.year === e.year) s += 0.05;
    if (s >= 0.84 && (!best || s > best.s)) best = { e, s };
  }
  return best?.e ?? null;
}

export const anilist = new AniListProvider();
