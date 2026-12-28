import type { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "./auth";
import { db } from "./db";

/** Never pass secrets in detail: the log is shown in the admin UI. */
export async function audit(actor: SessionUser | null, action: string, target?: string, detail?: Prisma.InputJsonValue) {
  await db.auditLog.create({ data: { actorId: actor?.id, actor: actor?.username ?? "system", action, target, detail } });
}
