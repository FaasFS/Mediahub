import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { db } from "@/server/db";
import { getDetails } from "@/server/metadata/service";
import { HDR_FORMATS } from "@/server/settings";

const body = z.object({
  native4k: z.boolean().nullable(),
  masterNote: z.string().max(300).nullable().transform((v) => v || null),
  hdrFormats: z.array(z.enum(HDR_FORMATS)),
  sourceUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]).nullable().transform((v) => v || null),
});

export const PUT = route({ auth: "admin", body }, async ({ user, params, body }) => {
  const { media } = await getDetails(decodeURIComponent(params.id!));
  const data = { ...body, updatedBy: user.username };
  await db.sourceSpec.upsert({ where: { mediaId: media.id }, create: { mediaId: media.id, ...data }, update: data });
  await audit(user, "media.source_spec", media.id, { title: media.title, ...body });
});

export const DELETE = route({ auth: "admin" }, async ({ user, params }) => {
  const id = decodeURIComponent(params.id!);
  await db.sourceSpec.deleteMany({ where: { mediaId: id } });
  await audit(user, "media.source_spec_removed", id);
});
