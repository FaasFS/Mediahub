import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { checkCredentials, startSession } from "@/server/auth";
import { hashPassword } from "@/server/crypto";
import { db } from "@/server/db";
import { password } from "@/server/validation";

export const POST = route({ auth: "user", body: z.object({ current: z.string().max(200), next: password }), perMinute: 5 }, async ({ user, body }) => {
  await checkCredentials(user.username, body.current);
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.next) } });
  await db.session.deleteMany({ where: { userId: user.id } }); // sign out everywhere else
  await startSession(user.id);
  await audit(user, "auth.password_changed");
});
