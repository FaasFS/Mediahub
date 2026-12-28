import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { password } from "@/server/validation";

const body = z.object({ role: z.enum(["ADMIN", "USER"]).optional(), disabled: z.boolean().optional(), password: password.optional() });

export const PATCH = route({ auth: "admin", body }, async ({ user, params, body }) => {
  const target = await db.user.findUnique({ where: { id: params.id! } });
  if (!target) throw new AppError(404, "not_found", "User not found.");
  // Prevents locking everyone out.
  if (target.id === user.id && (body.disabled || body.role === "USER")) throw new AppError(400, "self", "You cannot disable or demote yourself.");
  const { password: next, ...rest } = body;
  await db.user.update({ where: { id: target.id }, data: { ...rest, ...(next && { passwordHash: await hashPassword(next) }) } });
  if (body.disabled || next) await db.session.deleteMany({ where: { userId: target.id, ...(target.id === user.id && { NOT: { userId: user.id } }) } });
  await audit(user, "user.update", target.username, { ...rest, passwordChanged: Boolean(next) });
});
