import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { createFirstAdmin, startSession } from "@/server/auth";
import { newCredentials } from "@/server/validation";

export const POST = route({ auth: "public", body: newCredentials, perMinute: 10 }, async ({ body }) => {
  const user = await createFirstAdmin(body.username, body.password);
  await startSession(user.id);
  await audit(user, "auth.setup");
});
