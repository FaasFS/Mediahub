import { z } from "zod";
import { db } from "./db";

export const HDR_FORMATS = ["Dolby Vision", "HDR10+", "HDR10"] as const;

export const settingsSchema = z.object({
  approvalEnabled: z.boolean().default(true),
  /** Skip approval for requests made by administrators. */
  adminAutoApprove: z.boolean().default(true),
  maxResolution: z.union([z.literal(2160), z.literal(1080), z.literal(720)]).default(2160),
  allow4k: z.boolean().default(true),
  /** Formats the playback setup supports. Empty = SDR only. */
  hdrFormats: z.array(z.enum(HDR_FORMATS)).default(["Dolby Vision", "HDR10+", "HDR10"]),
  mode: z.enum(["balanced", "storage", "quality"]).default("balanced"),
  aiAdvisor: z.boolean().default(false),
});
export type Settings = z.infer<typeof settingsSchema>;

export async function getSettings(): Promise<Settings> {
  const row = await db.setting.findUnique({ where: { key: "app" } });
  return settingsSchema.parse(row?.value ?? {});
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = settingsSchema.parse({ ...(await getSettings()), ...patch });
  await db.setting.upsert({ where: { key: "app" }, create: { key: "app", value: next }, update: { value: next } });
  return next;
}
