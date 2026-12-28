import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { User } from "@/generated/prisma/client";
import { hashPassword, randomToken, sha256, verifyPassword } from "./crypto";
import { db } from "./db";
import { env } from "./env";
import { AppError } from "./errors";

const COOKIE = "umh_session";
const TTL_DAYS = 30;

export type SessionUser = Pick<User, "id" | "username" | "role">;

export async function startSession(userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + TTL_DAYS * 86400_000);
  await db.session.create({ data: { tokenHash: sha256(token), userId, expiresAt } });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env().APP_URL.startsWith("https:"),
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(COOKIE);
}

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const s = await db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!s || s.expiresAt < new Date() || s.user.disabled) return null;
  return { id: s.user.id, username: s.user.username, role: s.user.role };
});

/** For pages: redirects instead of throwing. */
export async function requireUser(): Promise<SessionUser> {
  const user = await currentUser();
  if (user) return user;
  redirect((await db.user.count()) ? "/login" : "/setup");
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/");
  return user;
}

let dummy: Promise<string> | undefined;

export async function checkCredentials(username: string, password: string): Promise<SessionUser> {
  const user = await db.user.findUnique({ where: { username: username.toLowerCase() } });
  // Always do the hash work, so response time does not reveal whether an account exists.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (dummy ??= hashPassword(randomToken()))));
  if (!user || !ok || user.disabled) throw new AppError(401, "bad_credentials", "Incorrect username or password.");
  return user;
}

/** Creates the first administrator. The lock prevents two concurrent setups. */
export async function createFirstAdmin(username: string, password: string) {
  const passwordHash = await hashPassword(password);
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(724001)`;
    if (await tx.user.count()) throw new AppError(409, "already_set_up", "Setup has already been completed.");
    return tx.user.create({ data: { username: username.toLowerCase(), passwordHash, role: "ADMIN" } });
  });
}
