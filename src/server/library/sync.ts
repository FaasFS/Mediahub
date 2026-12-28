import type { Instance, Prisma } from "@/generated/prisma/client";
import type { StatusName } from "@/lib/types";
import { RadarrService } from "../arr/client";
import { connect, listInstances, withHealth } from "../arr/instances";
import type { Movie, QueueRecord, Series } from "../arr/types";
import { db } from "../db";
import { messageOf, UpstreamError } from "../errors";
import { tmdb } from "../metadata/tmdb";
import { notify } from "../notifications/service";
import { enqueueSubmit } from "../queue";
import { deriveMovie, deriveSeries, type Derived } from "../requests/status";
import { transition } from "../requests/service";

type ItemData = Omit<Prisma.LibraryItemCreateManyInput, "instanceId" | "lastSeenSync">;

const poster = (x: Movie | Series) => x.images?.find((i) => i.coverType === "poster")?.remoteUrl ?? null;

const fromMovie = (m: Movie): ItemData => ({
  arrId: m.id, type: "MOVIE", tmdbId: m.tmdbId || null, imdbId: m.imdbId ?? null, title: m.title, year: m.year || null, poster: poster(m),
  monitored: m.monitored, hasFile: m.hasFile, percent: m.hasFile ? 100 : 0, sizeOnDisk: BigInt(m.sizeOnDisk ?? 0),
  quality: m.movieFile?.quality?.quality.name ?? null, resolution: m.movieFile?.quality?.quality.resolution || null,
  hdr: m.movieFile?.mediaInfo?.videoDynamicRangeType || null, addedAt: m.added ? new Date(m.added) : null,
});

const fromSeries = (s: Series): ItemData => {
  const have = s.statistics?.episodeFileCount ?? 0;
  const aired = s.statistics?.episodeCount ?? 0;
  return {
    arrId: s.id, type: "TV", tvdbId: s.tvdbId || null, tmdbId: s.tmdbId || null, imdbId: s.imdbId ?? null, title: s.title, year: s.year || null, poster: poster(s),
    monitored: s.monitored, hasFile: have > 0, percent: aired ? Math.min(100, Math.floor((have / aired) * 100)) : 0,
    sizeOnDisk: BigInt(s.statistics?.sizeOnDisk ?? 0), addedAt: s.added ? new Date(s.added) : null,
  };
};

export async function syncInstance(i: Instance): Promise<number> {
  const c = connect(i);
  const { version, items } = await withHealth(i, async () => ({
    version: (await c.test()).version,
    items: c instanceof RadarrService ? (await c.movies()).map(fromMovie) : (await c.allSeries()).map(fromSeries),
  }));
  const now = new Date();

  // Sonarr v3 does not report TMDB ids. Keep ones we already resolved and look up a few new ones per run.
  const unresolved = items.filter((x) => x.type === "TV" && !x.tmdbId && x.tvdbId);
  if (unresolved.length) {
    const known = await db.libraryItem.findMany({ where: { instanceId: i.id, tmdbId: { not: null } }, select: { tvdbId: true, tmdbId: true } });
    const ids = new Map(known.map((k) => [k.tvdbId, k.tmdbId]));
    let budget = (await tmdb.enabled()) ? 60 : 0;
    for (const x of unresolved) {
      x.tmdbId = ids.get(x.tvdbId ?? null) ?? null;
      if (!x.tmdbId && budget-- > 0) x.tmdbId = (await tmdb.findByTvdb(x.tvdbId!).catch(() => null))?.tmdbId ?? null;
    }
  }
  // Replaced atomically, so a reader never sees an empty or half-written library.
  await db.$transaction(
    async (tx) => {
      // Two syncs of one instance may overlap; the second waits and then replaces the first.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(724002, hashtext(${i.id}))`;
      await tx.libraryItem.deleteMany({ where: { instanceId: i.id } });
      for (let n = 0; n < items.length; n += 1000)
        await tx.libraryItem.createMany({ data: items.slice(n, n + 1000).map((x) => ({ ...x, instanceId: i.id, lastSeenSync: now })) });
      await tx.instance.update({ where: { id: i.id }, data: { lastSyncAt: now, version } });
    },
    { timeout: 60_000 },
  );
  return items.length;
}

const usable = async () => (await listInstances()).filter((i) => i.enabled && i.url && i.apiKeyEnc);

/** One offline instance never stops the others. */
export async function syncLibraries(only?: string) {
  await Promise.all(
    (await usable()).filter((i) => !only || i.id === only).map((i) =>
      syncInstance(i).then((n) => console.log(`[sync] ${i.name}: ${n} items`), (e) => console.warn(`[sync] ${i.name}: ${messageOf(e)}`)),
    ),
  );
}

const TRACKED: StatusName[] = ["SENT", "MONITORED", "SEARCHING", "DOWNLOADING"];

/** Refreshes queues and moves requests along. */
export async function syncStatuses() {
  await Promise.all(
    (await usable()).map(async (i) => {
      try {
        const c = connect(i);
        const queue = await withHealth(i, () => c.queue());
        const slim = queue.slice(0, 100).map((q) => ({
          title: q.title, status: q.trackedDownloadState ?? q.status, percent: q.size ? Math.floor(((q.size - q.sizeleft) / q.size) * 100) : 0,
          timeleft: q.timeleft ?? null, arrId: q.movieId ?? q.seriesId ?? null,
        }));
        await db.instance.update({ where: { id: i.id }, data: { queue: slim } });
        const requests = await db.request.findMany({
          where: { instanceId: i.id, arrId: { not: null }, status: { in: [...TRACKED, "FAILED"] } },
          include: { media: { select: { title: true } } },
        });
        for (const r of requests) await syncRequest(c, queue, r).catch((e) => console.warn(`[status] ${r.media.title}: ${messageOf(e)}`));
      } catch (e) {
        console.warn(`[status] ${i.name}: ${messageOf(e)}`);
      }
    }),
  );
  // Outbox: approved requests whose job was lost, e.g. because Redis was down.
  const waiting = await db.request.findMany({ where: { status: "APPROVED", updatedAt: { lt: new Date(Date.now() - 60_000) } }, select: { id: true } });
  for (const r of waiting) await enqueueSubmit(r.id);
}

type Tracked = Prisma.RequestGetPayload<{ include: { media: { select: { title: true } } } }>;

async function syncRequest(c: ReturnType<typeof connect>, queue: QueueRecord[], r: Tracked) {
  let next: Derived;
  try {
    next = c instanceof RadarrService ? deriveMovie(await c.movie(r.arrId!), queue) : deriveSeries(await c.series(r.arrId!), queue, r.seasons);
  } catch (e) {
    if (!(e instanceof UpstreamError && e.kind === "not_found")) throw e;
    next = { status: "FAILED", message: "The title was removed from Radarr/Sonarr" };
  }
  if (next.status === r.status) return;
  // A failure stays visible until a download actually resumes or finishes.
  if (r.status === "FAILED" && !["DOWNLOADING", "AVAILABLE"].includes(next.status)) return;
  if (!(await transition(r.id, [r.status], next.status, next.message, { error: next.status === "FAILED" ? next.message : null }))) return;
  const base = { path: `/requests#${r.id}`, requesterId: r.requestedById };
  if (next.status === "AVAILABLE") await notify("available", { ...base, title: `Available: ${r.media.title}`, body: next.message });
  if (next.status === "FAILED") await notify("failed", { ...base, title: `Failed: ${r.media.title}`, body: next.message });
}
