import { z } from "zod";
import { route } from "@/server/api";
import { RadarrService, SonarrService } from "@/server/arr/client";
import { connect, listInstances } from "@/server/arr/instances";
import { AppError } from "@/server/errors";
import { parseTargetUrl } from "@/server/net";
import { profileRange } from "@/server/quality/profiles";
import { SLOTS, type SlotId } from "@/server/routing/route";

const body = z.object({ url: z.string().max(300), apiKey: z.string().trim().max(200).default("") });

/** Tests a connection and returns the live profiles and folders, so the form offers real choices. */
export const POST = route({ auth: "admin", body, perMinute: 30 }, async ({ params, body }) => {
  const i = (await listInstances()).find((x) => x.id === params.id);
  if (!i) throw new AppError(404, "not_found", "Unknown instance.");
  const url = parseTargetUrl(body.url);
  if (!body.apiKey && (url !== i.url || !i.apiKeyEnc)) throw new AppError(400, "key_required", "Enter the API key to test this URL.");
  const conn = { name: i.name, url, apiKey: body.apiKey };
  const client = !body.apiKey ? connect(i) : SLOTS[i.id as SlotId].app === "Radarr" ? new RadarrService(conn) : new SonarrService(conn);
  const { version } = await client.test();
  const [profiles, folders, languages] = await Promise.all([
    client.qualityProfiles(),
    client.rootFolders(),
    client instanceof SonarrService ? client.languageProfiles() : [],
  ]);
  return {
    version,
    profiles: profiles.map(profileRange).map((p) => ({ id: p.id, name: p.name, max: p.max })),
    folders: folders.map((f) => ({ path: f.path, accessible: f.accessible, freeSpace: f.freeSpace })),
    languages: languages.map((l) => ({ id: l.id, name: l.name })),
  };
});
