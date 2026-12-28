import { z } from "zod";
import { KEY_NAMES, type KeyName } from "@/lib/api-keys";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { getKeys, saveKeys } from "@/server/keys";
import { enqueueMaintenance } from "@/server/queue";
import { keyValues } from "@/server/validation";

const names = z.array(z.enum(KEY_NAMES)).default([]);

export const PUT = route({ auth: "admin", body: z.object({ set: keyValues, remove: names, reset: names }) }, async ({ user, body }) => {
  const before = await getKeys();
  await saveKeys(body);
  const after = await getKeys();
  // Names only: the audit log is readable in the interface.
  await audit(user, "keys.update", undefined, { set: Object.keys(body.set), removed: body.remove, reset: body.reset });

  const changed = (n: KeyName) => before[n] !== after[n];
  // Saved details were made without the new source, so load them again when they are next opened.
  if ((["TVDB_API_KEY", "TVDB_PIN", "MAL_CLIENT_ID", "IMDB_DATASETS_ENABLED"] as const).some(changed)) await db.media.updateMany({ data: { detailsAt: null } });
  // These otherwise run once a day.
  const later = (job: "seed-index" | "imdb-import") => enqueueMaintenance(job).catch((e: Error) => console.warn(`[keys] could not start ${job}:`, e.message));
  if (changed("TMDB_API_KEY") && after.TMDB_API_KEY) await later("seed-index");
  if (changed("IMDB_DATASETS_ENABLED") && after.IMDB_DATASETS_ENABLED === "true") await later("imdb-import");
});
