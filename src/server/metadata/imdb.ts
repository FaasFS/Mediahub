import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { db } from "../db";
import { getKeys } from "../keys";

/**
 * IMDb has no free public API. Its official non-commercial datasets are the legitimate source, so this
 * provider imports the ratings file (opt-in) instead of scraping. IMDb IDs themselves come from TMDB.
 */
export class IMDbMetadataProvider {
  readonly name = "IMDb";
  enabled = async () => (await getKeys()).IMDB_DATASETS_ENABLED === "true";

  async rating(imdbId: string | null): Promise<{ rating: number; votes: number } | null> {
    if (!imdbId || !(await this.enabled())) return null;
    const r = await db.imdbRating.findUnique({ where: { imdbId } });
    return r && { rating: r.rating, votes: r.votes };
  }

  async importRatings(minVotes = 100): Promise<number> {
    const res = await fetch("https://datasets.imdbws.com/title.ratings.tsv.gz", { signal: AbortSignal.timeout(300_000) });
    if (!res.ok || !res.body) throw new Error(`IMDb dataset download failed (HTTP ${res.status})`);
    const lines = createInterface({ input: Readable.fromWeb(res.body as never).pipe(createGunzip()) });
    let ids: string[] = [], ratings: number[] = [], votes: number[] = [], total = 0;
    const flush = async () => {
      if (!ids.length) return;
      await db.$executeRaw`
        INSERT INTO "ImdbRating" ("imdbId", rating, votes)
        SELECT * FROM unnest(${ids}::text[], ${ratings}::float8[], ${votes}::int[])
        ON CONFLICT ("imdbId") DO UPDATE SET rating = EXCLUDED.rating, votes = EXCLUDED.votes`;
      total += ids.length;
      ids = []; ratings = []; votes = [];
    };
    for await (const line of lines) {
      const [id, rating, count] = line.split("\t");
      if (!id?.startsWith("tt") || Number(count) < minVotes) continue;
      ids.push(id); ratings.push(Number(rating)); votes.push(Number(count));
      if (ids.length >= 5000) await flush();
    }
    await flush();
    return total;
  }
}

export const imdb = new IMDbMetadataProvider();
