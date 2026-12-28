import { Queue, type JobsOptions } from "bullmq";
import { env } from "./env";

export const QUEUES = { requests: "umh-requests", notifications: "umh-notifications", maintenance: "umh-maintenance" } as const;
type QueueName = keyof typeof QUEUES;

export const queueConnection = () => ({ url: env().REDIS_URL, maxRetriesPerRequest: null });

const store = globalThis as unknown as { __umhQueues?: Partial<Record<QueueName, Queue>> };

export function queue(name: QueueName): Queue {
  const all = (store.__umhQueues ??= {});
  if (!all[name]) {
    // Fail fast in web requests instead of waiting for Redis to return.
    all[name] = new Queue(QUEUES[name], { connection: { ...queueConnection(), maxRetriesPerRequest: 1, enableOfflineQueue: true, connectTimeout: 3000 } });
    all[name].on("error", (e) => console.warn(`[queue ${name}]`, e.message));
  }
  return all[name]!;
}

const retry: JobsOptions = { removeOnComplete: true, removeOnFail: true };

/**
 * Best effort: the database row is the source of truth, and the worker periodically re-queues approved
 * requests that have no job, so a Redis outage delays a request rather than losing it.
 */
export async function enqueueSubmit(requestId: string) {
  try {
    await queue("requests").add("submit", { requestId }, { ...retry, jobId: `submit-${requestId}`, attempts: 8, backoff: { type: "exponential", delay: 15_000 } });
  } catch (e) {
    console.warn("[queue] could not enqueue submit; the worker will pick it up", (e as Error).message);
  }
}

export const enqueueNotification = (data: { channel: string; title: string; body: string; link: string | null }) =>
  queue("notifications").add("deliver", data, { ...retry, attempts: 5, backoff: { type: "exponential", delay: 10_000 } });

export const enqueueMaintenance = (name: "library-sync" | "status-sync" | "seed-index" | "imdb-import" | "ai-estimate", data: object = {}) =>
  queue("maintenance").add(name, data, {
    ...retry,
    // Repeated clicks collapse into one job. A saved instance always syncs, since its settings just changed.
    ...(!("instanceId" in data) && { jobId: `manual-${name}-${"mediaId" in data ? String(data.mediaId).replace(":", "-") : "all"}` }),
  });
