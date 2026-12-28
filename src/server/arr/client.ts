import { UpstreamError } from "../errors";
import { fetchJson } from "../net";
import type { LanguageProfile, Movie, QualityProfile, QueueRecord, RootFolder, Series } from "./types";

export interface ArrConnection {
  name: string;
  url: string;
  apiKey: string;
}

/** Radarr/Sonarr return either [{errorMessage}] (validation) or {message}. */
function arrError(body: unknown): string | undefined {
  const text = Array.isArray(body)
    ? body.map((e) => e?.errorMessage).filter(Boolean).join("; ")
    : (body as { message?: string } | null)?.message;
  return text ? text.slice(0, 300) : undefined;
}

abstract class ArrService {
  abstract readonly app: "Radarr" | "Sonarr";
  constructor(protected conn: ArrConnection) {}

  protected call<T>(path: string, o: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
    return fetchJson<T>(`${this.conn.url}/api/v3${path}`, {
      service: this.conn.name,
      headers: { "x-api-key": this.conn.apiKey },
      guarded: true,
      errorMessage: arrError,
      ...o,
    });
  }

  /** Confirms URL, key and that the right application is answering. */
  async test(): Promise<{ version: string }> {
    const s = await this.call<{ appName?: string; version?: string }>("/system/status", { timeoutMs: 8000 });
    if (s?.appName !== this.app)
      throw new UpstreamError(this.conn.name, "invalid", `expected ${this.app} but ${s?.appName ? `found ${s.appName}` : "found another application"} at this URL.`);
    return { version: s.version ?? "unknown" };
  }

  qualityProfiles = () => this.call<QualityProfile[]>("/qualityprofile");
  rootFolders = () => this.call<RootFolder[]>("/rootfolder");

  async queue(): Promise<QueueRecord[]> {
    const out: QueueRecord[] = [];
    for (let page = 1; page <= 10; page++) {
      const r = await this.call<{ records: QueueRecord[]; totalRecords: number }>(`/queue?page=${page}&pageSize=200`);
      out.push(...r.records);
      if (!r.records.length || out.length >= r.totalRecords) break;
    }
    return out;
  }
}

export interface AddMovie {
  tmdbId: number;
  qualityProfileId: number;
  rootFolder: string;
  monitored: boolean;
  minimumAvailability: string;
  search: boolean;
}

export class RadarrService extends ArrService {
  readonly app = "Radarr";

  movies = () => this.call<Movie[]>("/movie", { timeoutMs: 60_000 });
  movie = (id: number) => this.call<Movie>(`/movie/${id}`);

  async findByTmdb(tmdbId: number): Promise<Movie | null> {
    const list = await this.call<Movie[]>(`/movie?tmdbId=${tmdbId}`);
    return list.find((m) => m.tmdbId === tmdbId) ?? null;
  }

  lookupTerm = (term: string) => this.call<Partial<Movie>[]>(`/movie/lookup?${new URLSearchParams({ term })}`);

  async add(o: AddMovie): Promise<Movie> {
    const found = await this.call<Record<string, unknown>>(`/movie/lookup/tmdb?tmdbId=${o.tmdbId}`, { timeoutMs: 30_000 });
    return this.call<Movie>("/movie", {
      method: "POST",
      timeoutMs: 30_000,
      body: {
        ...found,
        id: 0,
        qualityProfileId: o.qualityProfileId,
        rootFolderPath: o.rootFolder,
        monitored: o.monitored,
        minimumAvailability: o.minimumAvailability,
        addOptions: { monitor: "movieOnly", searchForMovie: o.search },
      },
    });
  }

  search = (id: number) => this.call("/command", { method: "POST", body: { name: "MoviesSearch", movieIds: [id] } });
  remove = (id: number) => this.call(`/movie/${id}?deleteFiles=false&addImportExclusion=false`, { method: "DELETE" });
}

export interface AddSeries {
  tvdbId: number;
  qualityProfileId: number;
  languageProfileId: number | null;
  rootFolder: string;
  monitored: boolean;
  anime: boolean;
  /** Empty = every regular season. */
  seasons: number[];
  search: boolean;
}

export class SonarrService extends ArrService {
  readonly app = "Sonarr";

  allSeries = () => this.call<Series[]>("/series", { timeoutMs: 60_000 });
  series = (id: number) => this.call<Series>(`/series/${id}`);

  /** Language profiles exist only in Sonarr v3; v4 returns a single placeholder. */
  async languageProfiles(): Promise<LanguageProfile[]> {
    try {
      const list = await this.call<LanguageProfile[]>("/languageprofile");
      return list.filter((p) => p.name !== "Deprecated");
    } catch (e) {
      if (e instanceof UpstreamError && e.kind === "not_found") return [];
      throw e;
    }
  }

  async findByTvdb(tvdbId: number): Promise<Series | null> {
    const list = await this.call<Series[]>(`/series?tvdbId=${tvdbId}`);
    return list.find((s) => s.tvdbId === tvdbId) ?? null;
  }

  lookupTerm = (term: string) => this.call<Partial<Series>[]>(`/series/lookup?${new URLSearchParams({ term })}`);

  async add(o: AddSeries): Promise<Series> {
    const list = await this.call<Series[]>(`/series/lookup?term=${encodeURIComponent(`tvdb:${o.tvdbId}`)}`, { timeoutMs: 30_000 });
    const found = list.find((s) => s.tvdbId === o.tvdbId);
    if (!found) throw new UpstreamError(this.conn.name, "rejected", `could not find TVDB series ${o.tvdbId}.`);
    const wanted = (n: number) => (o.seasons.length ? o.seasons.includes(n) : n > 0);
    return this.call<Series>("/series", {
      method: "POST",
      timeoutMs: 30_000,
      body: {
        ...found,
        id: 0,
        qualityProfileId: o.qualityProfileId,
        ...(o.languageProfileId !== null && { languageProfileId: o.languageProfileId }),
        rootFolderPath: o.rootFolder,
        monitored: o.monitored,
        seasonFolder: true,
        seriesType: o.anime ? "anime" : "standard",
        seasons: found.seasons.map((s) => ({ seasonNumber: s.seasonNumber, monitored: wanted(s.seasonNumber) })),
        // No "monitor" option: it would override the per-season selection above.
        addOptions: { searchForMissingEpisodes: o.search, searchForCutoffUnmetEpisodes: false },
      },
    });
  }

  search = (id: number) => this.call("/command", { method: "POST", body: { name: "SeriesSearch", seriesId: id } });
  remove = (id: number) => this.call(`/series/${id}?deleteFiles=false&addImportListExclusion=false`, { method: "DELETE" });
}
