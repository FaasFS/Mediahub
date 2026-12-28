import { getKeys } from "../keys";
import { fetchJson } from "../net";
import { cached } from "../redis";

/** Official MyAnimeList v2 API (optional; needs a client id). Entries are found through AniList's MAL id. */
export class MyAnimeListProvider {
  readonly name = "MyAnimeList";
  enabled = async () => Boolean((await getKeys()).MAL_CLIENT_ID);

  async byId(id: number): Promise<{ id: number; score: number | null }> {
    return cached(`mal:${id}`, 7 * 86400, async () => {
      const r = await this.call(id, (await getKeys()).MAL_CLIENT_ID!);
      return { id: r.id, score: r.mean ?? null };
    });
  }

  private call(id: number, clientId: string) {
    return fetchJson<{ id: number; mean?: number }>(`https://api.myanimelist.net/v2/anime/${id}?fields=mean,media_type`, {
      service: this.name,
      headers: { "x-mal-client-id": clientId },
      errorMessage: (b) => (b as { message?: string } | null)?.message,
    });
  }

  /** Throws when MyAnimeList does not accept the client ID. */
  check = (clientId: string) => this.call(1, clientId);
}

export const mal = new MyAnimeListProvider();
