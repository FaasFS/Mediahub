import type { Media } from "@/generated/prisma/client";
import type { MediaDetails, QualityRecommendation } from "@/lib/types";
import { db } from "../db";
import { getSettings } from "../settings";
import { dbType } from "../metadata/service";
import { recommendQuality, type AiEstimate } from "./engine";

/** Collects stored facts for a title and runs the engine. */
export async function recommendFor(media: MediaDetails, row: Media, isAnime: boolean): Promise<QualityRecommendation> {
  const [settings, spec, file] = await Promise.all([
    getSettings(),
    db.sourceSpec.findUnique({ where: { mediaId: media.id } }),
    db.libraryItem.findFirst({
      where: { type: dbType(media.type), hasFile: true, resolution: { not: null }, OR: [{ tmdbId: media.tmdbId }, ...(media.tvdbId ? [{ tvdbId: media.tvdbId }] : [])] },
      include: { instance: { select: { name: true } } },
    }),
  ]);
  return recommendQuality({
    media, isAnime, settings, spec,
    ai: settings.aiAdvisor ? (row.aiEstimate as unknown as AiEstimate | null) : null,
    libraryFile: file && { resolution: file.resolution, hdr: file.hdr, instance: file.instance.name },
  });
}
