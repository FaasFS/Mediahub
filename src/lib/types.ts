/** Types shared between server and browser. Nothing secret belongs here. */

export type MediaKind = "movie" | "tv";
export type AnimeLevelName = "DEFINITELY" | "LIKELY" | "POSSIBLY" | "NOT";
export type StatusName =
  | "PENDING" | "APPROVED" | "SENT" | "MONITORED" | "SEARCHING" | "DOWNLOADING"
  | "AVAILABLE" | "FAILED" | "DECLINED" | "CANCELLED";

/** Statuses that block another request for the same title. Mirrors the partial unique index. */
export const ACTIVE_STATUSES: StatusName[] = ["PENDING", "APPROVED", "SENT", "MONITORED", "SEARCHING", "DOWNLOADING"];

export interface MediaSummary {
  id: string;
  type: MediaKind;
  tmdbId: number;
  tvdbId: number | null;
  imdbId: string | null;
  title: string;
  originalTitle: string;
  altTitles: string[];
  overview: string;
  releaseDate: string | null;
  year: number | null;
  poster: string | null;
  backdrop: string | null;
  genres: string[];
  originalLanguage: string | null;
  countries: string[];
  popularity: number;
  rating: number | null;
  votes: number;
}

export interface SeasonInfo {
  number: number;
  name: string;
  episodes: number;
  airDate: string | null;
  poster: string | null;
}

export interface EpisodeInfo {
  number: number;
  name: string;
  overview: string;
  airDate: string | null;
  runtime: number | null;
  still: string | null;
}

export interface ReleaseNote {
  country: string;
  kind: "digital" | "physical";
  date: string;
  note: string;
}

export interface MediaDetails extends MediaSummary {
  tagline: string;
  status: string;
  runtime: number | null;
  studios: string[];
  studioCountries: string[];
  networks: string[];
  keywords: string[];
  cast: { name: string; role: string; photo: string | null }[];
  crew: { name: string; job: string }[];
  seasons: SeasonInfo[];
  releases: ReleaseNote[];
  tvdbGenres: string[];
  imdbRating: { rating: number; votes: number } | null;
  anilist: AniListMatch | null;
  mal: { id: number; score: number | null } | null;
  /** Providers that failed or are not configured, for display. */
  warnings: string[];
}

export interface AniListMatch {
  id: number;
  malId: number | null;
  titles: string[];
  synonyms: string[];
  format: string | null;
  year: number | null;
  country: string | null;
  studios: string[];
  score: number | null;
  source: string | null;
}

export interface AnimeSignal {
  source: string;
  detail: string;
  points: number;
}

export interface AnimeClassification {
  level: AnimeLevelName;
  score: number;
  signals: AnimeSignal[];
  overridden: boolean;
  /** Effective decision used for badges and filtering. */
  isAnime: boolean;
}

export interface LibraryState {
  instanceId: string;
  instanceName: string;
  hasFile: boolean;
  percent: number;
  quality: string | null;
}

export interface SearchResult extends MediaSummary {
  anime: AnimeClassification;
  library: LibraryState[];
  request: { id: string; status: StatusName } | null;
}

export type Resolution = 2160 | 1080 | 720;
export type FactStatus = "verified" | "estimated" | "unknown";

export interface QualityFact {
  label: string;
  value: string;
  status: FactStatus;
  source: string;
}

export interface QualityRecommendation {
  resolution: Resolution;
  /** 0-100: how worthwhile 4K looks for this title. */
  score: number;
  threshold: number;
  confidence: "high" | "medium" | "low";
  headline: string;
  reasons: string[];
  facts: QualityFact[];
  /** Set when administrator limits lowered the result. */
  limitedBy: string | null;
  size: { p2160: string; p1080: string; basis: string } | null;
}

export const resolutionLabel = (r: number) => (r === 2160 ? "2160p (4K)" : `${r}p`);
