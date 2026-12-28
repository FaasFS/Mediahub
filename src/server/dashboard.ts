import type { MediaKind, MediaSummary, SearchResult } from "@/lib/types";
import { db } from "./db";
import { cached } from "./redis";
import { decorate, rememberMedia } from "./metadata/service";
import { tmdb } from "./metadata/tmdb";

const day = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);

/** Discovery rows come from TMDB and are cached for six hours. */
export async function discoveryRow(kind: "released" | "upcoming" | "anime"): Promise<SearchResult[]> {
  const items = await cached(`row:${kind}:${day(0)}`, 6 * 3600, async () => {
    const range = kind === "upcoming" ? [day(1), day(120)] : kind === "released" ? [day(-45), day(0)] : [day(-120), day(30)];
    const get = (type: MediaKind) =>
      tmdb.list(type, `/discover/${type}`, {
        sort_by: "popularity.desc",
        [type === "movie" ? "primary_release_date.gte" : "first_air_date.gte"]: range[0],
        [type === "movie" ? "primary_release_date.lte" : "first_air_date.lte"]: range[1],
        ...(kind === "anime" && { with_genres: 16, with_original_language: "ja" }),
      });
    const list: MediaSummary[] = (await Promise.all([get("movie"), get("tv")])).flat().sort((a, b) => b.popularity - a.popularity).slice(0, 20);
    await rememberMedia(list);
    return list;
  });
  return decorate(items);
}

export const recentlyAdded = (take = 18) =>
  db.libraryItem.findMany({ where: { hasFile: true }, orderBy: { addedAt: { sort: "desc", nulls: "last" } }, take, include: { instance: { select: { name: true } } } });

export async function instanceCounts() {
  const rows = await db.libraryItem.groupBy({ by: ["instanceId", "hasFile"], _count: true });
  const out: Record<string, { total: number; available: number }> = {};
  for (const r of rows) {
    const e = (out[r.instanceId] ??= { total: 0, available: 0 });
    e.total += r._count;
    if (r.hasFile) e.available += r._count;
  }
  return out;
}

export interface QueueEntry { title: string; status: string; percent: number; timeleft: string | null; arrId: number | null }
