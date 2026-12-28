import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { hashPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { newCredentials } from "@/server/validation";

export const POST = route({ auth: "admin", body: newCredentials.extend({ role: z.enum(["ADMIN", "USER"]) }) }, async ({ user, body }) => {
  const username = body.username.toLowerCase();
  if (await db.user.findUnique({ where: { username } })) throw new AppError(409, "exists", "That username is taken.");
  await db.user.create({ data: { username, passwordHash: await hashPassword(body.password), role: body.role } });
  await audit(user, "user.create", username, { role: body.role });
});
