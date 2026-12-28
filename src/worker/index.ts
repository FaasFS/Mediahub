import "dotenv/config";
import { Worker, type Job } from "bullmq";
import type { Prisma } from "@/generated/prisma/client";
import { ensureSlots } from "@/server/arr/instances";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { messageOf, UpstreamError } from "@/server/errors";
import { syncLibraries, syncStatuses } from "@/server/library/sync";
import { imdb } from "@/server/metadata/imdb";
import { getDetails, seedTitleIndex } from "@/server/metadata/service";
import { tmdb } from "@/server/metadata/tmdb";
import { deliver } from "@/server/notifications/service";
import { advisor } from "@/server/quality/advisor";
import { queue, queueConnection, QUEUES } from "@/server/queue";
import { failRequest, noteAttempt, submitRequest } from "@/server/requests/service";
import { getSettings } from "@/server/settings";

env(); // fail immediately on bad configuration
await ensureSlots();

async function submit(job: Job<{ requestId: string }>) {
  const { requestId } = job.data;
  try {
    await submitRequest(requestId);
  } catch (e) {
    const last = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    if (e instanceof UpstreamError && e.transient && !last) {
      await noteAttempt(requestId, e);
      throw e; // retried with backoff
    }
    console.warn(`[submit] ${requestId}: ${messageOf(e)}`);
    await failRequest(requestId, e);
  }
}

async function aiEstimate(mediaId: string) {
  if (!(await advisor.enabled()) || !(await getSettings()).aiAdvisor) return;
  const { media, anime, row } = await getDetails(mediaId);
  if (row.aiEstimate) return;
  const estimate = await advisor.advise(media, anime.isAnime);
  if (estimate) await db.media.update({ where: { id: mediaId }, data: { aiEstimate: estimate as unknown as Prisma.InputJsonValue } });
}

async function maintenance(job: Job) {
  switch (job.name) {
    case "library-sync": return syncLibraries(job.data.instanceId);
    case "status-sync": return syncStatuses();
    case "seed-index":
      if (await tmdb.enabled()) console.log(`[index] ${await seedTitleIndex()} titles indexed`);
      return;
    case "imdb-import":
      if (await imdb.enabled()) console.log(`[imdb] ${await imdb.importRatings()} ratings imported`);
      return;
    case "ai-estimate": return aiEstimate(job.data.mediaId);
    case "cleanup": {
      const old = (days: number) => new Date(Date.now() - days * 86400_000);
      await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      await db.notification.deleteMany({ where: { createdAt: { lt: old(90) } } });
      await db.auditLog.deleteMany({ where: { createdAt: { lt: old(365) } } });
    }
  }
}

const connection = queueConnection();
const workers = [
  new Worker(QUEUES.requests, submit, { connection, concurrency: 2 }),
  new Worker(QUEUES.notifications, (j: Job) => deliver(j.data.channel, j.data), { connection, concurrency: 3 }),
  // Separate slots, so a long import never delays status updates.
  new Worker(QUEUES.maintenance, maintenance, { connection, concurrency: 4, lockDuration: 120_000 }),
];
for (const w of workers) {
  w.on("failed", (job, e) => console.warn(`[${w.name}] ${job?.name} failed: ${e.message}`));
  w.on("error", (e) => console.warn(`[${w.name}] ${e.message}`));
}

const min = 60_000;
const q = queue("maintenance");
const opts = { opts: { removeOnComplete: true, removeOnFail: true } };
await q.upsertJobScheduler("status-sync", { every: 1 * min }, { name: "status-sync", ...opts });
await q.upsertJobScheduler("library-sync", { every: 10 * min }, { name: "library-sync", ...opts });
await q.upsertJobScheduler("seed-index", { every: 24 * 60 * min }, { name: "seed-index", ...opts });
await q.upsertJobScheduler("imdb-import", { every: 24 * 60 * min }, { name: "imdb-import", ...opts });
await q.upsertJobScheduler("cleanup", { every: 24 * 60 * min }, { name: "cleanup", ...opts });
console.log("[worker] ready");

let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await Promise.allSettled(workers.map((w) => w.close()));
    await db.$disconnect();
    process.exit(0);
  });
