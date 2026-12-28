import type { AniListMatch, AnimeClassification, AnimeLevelName, AnimeSignal, MediaSummary } from "@/lib/types";

/** Studios whose animated work is anime. Substring match on lowercase names. */
const ANIME_STUDIOS = [
  "studio ghibli", "toei animation", "mappa", "wit studio", "ufotable", "madhouse", "bones", "kyoto animation",
  "a-1 pictures", "cloverworks", "production i.g", "sunrise", "bandai namco filmworks", "trigger", "gainax", "khara",
  "pierrot", "tms entertainment", "tokyo movie shinsha", "comix wave", "science saru", "shaft", "j.c.staff",
  "david production", "white fox", "p.a. works", "doga kobo", "olm", "studio deen", "polygon pictures", "gonzo",
  "nippon animation", "tatsunoko", "studio chizu", "studio ponoc", "satelight", "lerche", "silver link", "orange co",
  "brain's base", "kinema citrus", "feel.", "manglobe", "xebec", "zero-g", "8bit", "liden films", "passione",
];

const EAST_ASIA = ["JP", "CN", "KR", "TW", "HK"];

export interface AnimeInput {
  media: Pick<MediaSummary, "genres" | "originalLanguage" | "countries" | "originalTitle">;
  studios?: string[];
  studioCountries?: string[];
  keywords?: string[];
  tvdbGenres?: string[];
  anilist?: AniListMatch | null;
  malListed?: boolean;
  /** Where the title already lives, if anywhere. */
  library?: "anime" | "regular" | null;
  override?: boolean | null;
}

export const LEVELS = { DEFINITELY: 80, LIKELY: 55, POSSIBLY: 35 } as const;

const levelFor = (s: number): AnimeLevelName =>
  s >= LEVELS.DEFINITELY ? "DEFINITELY" : s >= LEVELS.LIKELY ? "LIKELY" : s >= LEVELS.POSSIBLY ? "POSSIBLY" : "NOT";

/**
 * Evidence-based scoring. "Animated" is a gate, not merely a signal: without it a title is never anime,
 * which is what keeps Japanese live-action (and live-action adaptations of anime) out of the anime route.
 */
export function classifyAnime(i: AnimeInput): AnimeClassification {
  const signals: AnimeSignal[] = [];
  const add = (points: number, source: string, detail: string) => signals.push({ points, source, detail });

  const { genres, originalLanguage: lang } = i.media;
  const countries = [...new Set([...i.media.countries, ...(i.studioCountries ?? [])])];
  const animated = genres.includes("Animation");
  const tvdbAnime = i.tvdbGenres?.some((g) => /^anime$/i.test(g)) ?? false;
  const keywordAnime = i.keywords?.some((k) => /^anime$/i.test(k)) ?? false;
  const studio = i.studios?.find((s) => ANIME_STUDIOS.some((a) => s.toLowerCase().includes(a)));
  const japanese = countries.includes("JP");

  if (animated) add(20, "TMDB", "Genre: Animation");
  if (lang === "ja") add(25, "TMDB", "Original language: Japanese");
  if (japanese) add(15, "TMDB", "Produced in Japan");
  if (studio) add(20, "Studio", `Known anime studio: ${studio}`);
  if (keywordAnime) add(25, "TMDB", "Tagged with the keyword “anime”");
  if (tvdbAnime) add(30, "TVDB", "Genre: Anime");
  if (i.anilist) {
    const origin = i.anilist.country ?? "unknown origin";
    add(i.anilist.country === "JP" ? 40 : 35, "AniList", `Listed as “${i.anilist.titles[0]}” (${i.anilist.format ?? "?"}, ${i.anilist.year}, ${origin})`);
  }
  if (i.malListed) add(10, "MyAnimeList", "Listed on MyAnimeList");
  if (i.library === "anime") add(25, "Library", "Already in an anime instance");
  if (i.library === "regular") add(-10, "Library", "Already in a regular instance");
  if (animated && lang !== "ja" && countries.length > 0 && !countries.some((c) => EAST_ASIA.includes(c)))
    add(-30, "TMDB", `Western animation (${countries.join(", ")})`);

  let score = signals.reduce((n, s) => n + s.points, 0);

  if (!animated) {
    const known = genres.length > 0;
    // With no genre data at all we cannot tell, so specialist databases may still raise it to "possibly".
    const cap = known ? (tvdbAnime ? LEVELS.POSSIBLY : 10) : i.anilist || tvdbAnime ? LEVELS.LIKELY - 1 : LEVELS.POSSIBLY - 1;
    if (score > cap) {
      add(cap - score, "Rule", known ? "Not animated: live-action is never anime" : "No genre data, so animation is unconfirmed");
      score = cap;
    }
  }
  score = Math.max(0, Math.min(100, score));

  const level = levelFor(score);
  const overridden = i.override === true || i.override === false;
  if (overridden) {
    signals.push({ points: 0, source: "Administrator", detail: `Manually set to ${i.override ? "anime" : "not anime"}` });
    return { level: i.override ? "DEFINITELY" : "NOT", score: i.override ? 100 : 0, signals, overridden, isAnime: i.override! };
  }
  return { level, score, signals, overridden, isAnime: level === "DEFINITELY" || level === "LIKELY" };
}
