/** The parts of the Radarr/Sonarr v3 API this application relies on. */

export interface Quality {
  id: number;
  name: string;
  resolution: number;
}
export interface QualityProfileItem {
  id?: number;
  name?: string;
  quality?: Quality;
  items?: QualityProfileItem[];
  allowed: boolean;
}
export interface QualityProfile {
  id: number;
  name: string;
  cutoff: number;
  upgradeAllowed: boolean;
  items: QualityProfileItem[];
}
export interface RootFolder {
  id: number;
  path: string;
  accessible: boolean;
  freeSpace: number | null;
}
export interface LanguageProfile {
  id: number;
  name: string;
}
export interface ArrImage {
  coverType: string;
  remoteUrl?: string;
}
export interface MediaFile {
  quality?: { quality: Quality };
  mediaInfo?: { videoDynamicRangeType?: string; videoDynamicRange?: string };
}
export interface Movie {
  id: number;
  title: string;
  year: number;
  tmdbId: number;
  imdbId?: string;
  monitored: boolean;
  hasFile: boolean;
  isAvailable: boolean;
  added?: string;
  sizeOnDisk?: number;
  images?: ArrImage[];
  movieFile?: MediaFile;
}
export interface SeasonStats {
  episodeFileCount: number;
  episodeCount: number;
  totalEpisodeCount: number;
  sizeOnDisk?: number;
}
export interface Season {
  seasonNumber: number;
  monitored: boolean;
  statistics?: SeasonStats;
}
export interface Series {
  id: number;
  title: string;
  year: number;
  tvdbId: number;
  /** Sonarr v4 only */
  tmdbId?: number;
  imdbId?: string;
  monitored: boolean;
  added?: string;
  images?: ArrImage[];
  seasons: Season[];
  seriesType?: string;
  statistics?: SeasonStats;
}
export interface QueueRecord {
  id: number;
  movieId?: number;
  seriesId?: number;
  seasonNumber?: number;
  title: string;
  status: string;
  trackedDownloadStatus?: string;
  trackedDownloadState?: string;
  statusMessages?: { title: string; messages: string[] }[];
  errorMessage?: string;
  size: number;
  sizeleft: number;
  timeleft?: string;
}
