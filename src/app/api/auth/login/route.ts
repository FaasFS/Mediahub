import { z } from "zod";
import { clientId, route } from "@/server/api";
import { audit } from "@/server/audit";
import { checkCredentials, startSession } from "@/server/auth";
import { AppError } from "@/server/errors";
import { rateLimit } from "@/server/redis";

const body = z.object({ username: z.string().min(1).max(64), password: z.string().min(1).max(200) });

export const POST = route({ auth: "public", body, perMinute: 20 }, async ({ req, body }) => {
  await rateLimit(`login:${clientId(req)}:${body.username.toLowerCase()}`, 8, 300);
  try {
    const user = await checkCredentials(body.username, body.password);
    await startSession(user.id);
    await audit(user, "auth.login");
  } catch (e) {
    if (e instanceof AppError && e.status === 401) await audit(null, "auth.login_failed", body.username.toLowerCase());
    throw e;
  }
});
