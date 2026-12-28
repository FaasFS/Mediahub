import { z } from "zod";
import { KEY_SERVICES } from "@/lib/api-keys";
import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { getKeys } from "@/server/keys";
import { checkKeys } from "@/server/metadata/check-keys";
import { keyValues } from "@/server/validation";

/** Tries what was typed; anything left blank uses the key in use now. Nothing is saved. */
export const POST = route({ auth: "admin", perMinute: 10, body: z.object({ set: keyValues }) }, async ({ params, body }) => {
  const service = KEY_SERVICES.find((s) => s.id === params.service);
  if (!service) throw new AppError(404, "not_found", "Unknown service.");
  return { message: await checkKeys(service.id, { ...(await getKeys()), ...body.set }) };
});
