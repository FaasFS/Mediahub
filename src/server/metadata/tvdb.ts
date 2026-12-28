import type { MediaKind } from "@/lib/types";
import { env } from "../env";
import { UpstreamError } from "../errors";
import { getKeys } from "../keys";
import { fetchJson } from "../net";
import { cached } from "../redis";

export interface TvdbHit {
  type: MediaKind;
  tvdbId: number;
  tmdbId: number | null;
  title: string;
  aliases: string[];
  year: number | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

/** Official TVDB v4 API. */
export class TVDBProvider {
  readonly name = "TVDB";
  private token: { value: string; until: number; key: string } | null = null;
  enabled = async () => Boolean((await getKeys()).TVDB_API_KEY);

  private async login(): Promise<string> {
    const { TVDB_API_KEY: apikey = "", TVDB_PIN: pin } = await getKeys();
    const key = `${apikey} ${pin ?? ""}`;
    if (this.token && this.token.key === key && this.token.until > Date.now()) return this.token.value;
    const value = await this.check(apikey, pin);
    // Tokens are valid for a month; renew well before that.
    this.token = { value, until: Date.now() + 20 * 86400_000, key };
    return value;
  }

  /** Signs in and returns a session token. Throws when TVDB does not accept the key. */
  async check(apikey: string, pin?: string): Promise<string> {
    const r = await fetchJson<Raw>(`${env().TVDB_BASE_URL}/login`, { service: this.name, method: "POST", body: { apikey, ...(pin && { pin }) } });
    return r.data.token;
  }

  private async get(path: string, ttl = 6 * 3600): Promise<Raw> {
    return cached(`tvdb:${path}`, ttl, async () => {
      const call = async () =>
        fetchJson<Raw>(`${env().TVDB_BASE_URL}${path}`, { service: this.name, headers: { authorization: `Bearer ${await this.login()}` } });
      try {
        return (await call()).data;
      } catch (e) {
        if (!(e instanceof UpstreamError && e.kind === "auth")) throw e;
        this.token = null;
        return (await call()).data;
      }
    });
  }

  async search(query: string): Promise<TvdbHit[]> {
    const rows: Raw[] = (await this.get(`/search?${new URLSearchParams({ query, limit: "15" })}`)) ?? [];
    return rows
      .filter((r) => r.type === "series" || r.type === "movie")
      .map((r) => {
        const remote = (r.remote_ids ?? []).find((x: Raw) => /themoviedb/i.test(x.sourceName ?? ""));
        return {
          type: r.type === "movie" ? ("movie" as const) : ("tv" as const),
          tvdbId: Number(r.tvdb_id),
          tmdbId: Number(remote?.id) || null,
          title: r.translations?.eng ?? r.name,
          aliases: [r.name, ...(r.aliases ?? []), ...Object.values<string>(r.translations ?? {})].filter(Boolean),
          year: Number(r.year) || null,
        };
      });
  }

  async series(tvdbId: number): Promise<{ genres: string[]; aliases: string[] }> {
    const r = await this.get(`/series/${tvdbId}/extended?short=true`, 7 * 86400);
    return { genres: (r.genres ?? []).map((g: Raw) => g.name), aliases: (r.aliases ?? []).map((a: Raw) => a.name) };
  }
}

export const tvdb = new TVDBProvider();
