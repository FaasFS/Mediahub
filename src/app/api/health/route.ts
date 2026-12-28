import { db } from "@/server/db";
import { redis } from "@/server/redis";

export const dynamic = "force-dynamic";

/** For container health checks. Reveals nothing beyond up or down. */
export async function GET() {
  const check = (p: Promise<unknown>) => p.then(() => true, () => false);
  const [database, cache] = await Promise.all([check(db.$queryRaw`SELECT 1`), check(redis().ping())]);
  return Response.json({ database, redis: cache }, { status: database && cache ? 200 : 503 });
}
