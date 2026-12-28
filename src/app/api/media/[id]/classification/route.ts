import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { getDetails } from "@/server/metadata/service";

const body = z.object({ override: z.boolean().nullable(), reason: z.string().max(300).default("") });

export const PUT = route({ auth: "admin", body }, async ({ user, params, body }) => {
  const { media } = await getDetails(decodeURIComponent(params.id!));
  await db.media.update({ where: { id: media.id }, data: { animeOverride: body.override, overrideReason: body.reason || null } });
  await audit(user, "media.classification", media.id, { title: media.title, override: body.override, reason: body.reason });
});
