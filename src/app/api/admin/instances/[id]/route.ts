import { z } from "zod";
import { route } from "@/server/api";
import { keyContext, listInstances } from "@/server/arr/instances";
import { audit } from "@/server/audit";
import { encrypt } from "@/server/crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { parseTargetUrl } from "@/server/net";
import { enqueueMaintenance } from "@/server/queue";

const id = z.number().int().positive().nullable();
const body = z.object({
  name: z.string().trim().min(1).max(60),
  url: z.string().max(300),
  /** Blank keeps the saved key. */
  apiKey: z.string().trim().max(200).default(""),
  enabled: z.boolean(),
  defaultProfileId: id,
  profile2160: id,
  profile1080: id,
  profile720: id,
  languageProfileId: id,
  rootFolder: z.string().max(500).nullable(),
  monitored: z.boolean(),
  searchOnAdd: z.boolean(),
  minimumAvailability: z.enum(["announced", "inCinemas", "released"]),
});

export const PUT = route({ auth: "admin", body }, async ({ user, params, body }) => {
  const all = await listInstances();
  const current = all.find((i) => i.id === params.id);
  if (!current) throw new AppError(404, "not_found", "Unknown instance.");
  const { apiKey, ...rest } = body;
  const url = body.url ? parseTargetUrl(body.url) : "";
  if (body.enabled && (!url || (!apiKey && !current.apiKeyEnc))) throw new AppError(400, "incomplete", "Enter a URL and API key before enabling this instance.");
  // Never send a saved key to a new address; it has to be entered again.
  if (current.apiKeyEnc && !apiKey && url !== current.url) throw new AppError(400, "key_required", "Enter the API key again when changing the URL.");
  if (url && all.some((i) => i.id !== current.id && i.url === url)) throw new AppError(400, "duplicate_url", "Another instance already uses this URL. Each slot needs its own instance.");

  await db.instance.update({ where: { id: current.id }, data: { ...rest, url, ...(apiKey && { apiKeyEnc: encrypt(apiKey, keyContext(current.id)) }) } });
  if (url !== current.url) await db.libraryItem.deleteMany({ where: { instanceId: current.id } }); // belongs to the old server
  await audit(user, "instance.update", current.id, { ...rest, url, apiKeyChanged: Boolean(apiKey) });
  if (body.enabled) await enqueueMaintenance("library-sync", { instanceId: current.id }).catch(() => {});
});
