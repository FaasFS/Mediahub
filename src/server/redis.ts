import { Redis } from "ioredis";
import { AppError } from "./errors";
import { env } from "./env";

const store = globalThis as unknown as { __umhRedis?: Redis };

export function redis(): Redis {
  if (!store.__umhRedis) {
    const r = new Redis(env().REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
      retryStrategy: (n) => Math.min(n * 500, 10_000),
    });
    // Without a listener ioredis errors would crash the process; callers see their own failures.
    r.on("error", (e) => console.warn("[redis]", e.message));
    store.__umhRedis = r;
  }
  return store.__umhRedis;
}

const inflight = new Map<string, Promise<unknown>>();

/** Cache-aside. A Redis outage degrades to uncached calls rather than failing the request. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const k = `cache:${key}`;
  const hit = await redis().get(k).catch(() => null);
  if (hit !== null) return JSON.parse(hit) as T;
  const running = inflight.get(k);
  if (running) return running as Promise<T>;
  const p = (async () => {
    const value = await load();
    await redis().set(k, JSON.stringify(value), "EX", ttlSeconds).catch(() => {});
    return value;
  })().finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

const memory = new Map<string, { n: number; until: number }>();

/** Fixed-window counter. Falls back to per-process memory if Redis is down, so limits never vanish. */
export async function hit(key: string, windowSeconds: number): Promise<number> {
  const slot = Math.floor(Date.now() / (windowSeconds * 1000));
  const k = `rl:${key}:${slot}`;
  try {
    const res = await redis().multi().incr(k).expire(k, windowSeconds + 1).exec();
    const n = res?.[0]?.[1];
    if (typeof n === "number") return n;
  } catch {
    /* fall through */
  }
  const now = Date.now();
  if (memory.size > 5000) for (const [mk, v] of memory) if (v.until < now) memory.delete(mk);
  const cur = memory.get(k) ?? { n: 0, until: now + windowSeconds * 1000 };
  cur.n++;
  memory.set(k, cur);
  return cur.n;
}

export async function rateLimit(key: string, max: number, windowSeconds: number) {
  if ((await hit(key, windowSeconds)) > max)
    throw new AppError(429, "rate_limited", "Too many requests. Please wait a moment and try again.");
}
