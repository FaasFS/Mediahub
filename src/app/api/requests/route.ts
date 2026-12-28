import { z } from "zod";
import { route } from "@/server/api";
import { createRequest } from "@/server/requests/service";

const body = z.object({
  mediaId: z.string().max(20),
  seasons: z.array(z.number().int().min(0).max(5000)).max(500).optional(),
  forceAnime: z.boolean().optional(),
  qualityProfileId: z.number().int().positive().optional(),
  rootFolder: z.string().max(500).optional(),
});

export const POST = route({ auth: "user", body, perMinute: 30 }, async ({ user, body }) => {
  const r = await createRequest(user, body);
  return { id: r.id, status: r.status };
});
