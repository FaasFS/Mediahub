import { z } from "zod";
import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { search } from "@/server/metadata/service";

const query = z.object({
  q: z.string().max(120).default(""),
  page: z.coerce.number().int().min(1).max(20).default(1),
  type: z.enum(["movie", "tv"]).optional(),
  anime: z.enum(["anime", "regular"]).optional(),
  year: z.coerce.number().int().min(1880).max(2100).optional(),
  genre: z.string().max(40).optional(),
  language: z.string().regex(/^[a-z]{2}$/).optional(),
  status: z.enum(["available", "requested", "missing"]).optional(),
});

export const GET = route({ auth: "user", perMinute: 60 }, async ({ query: params }) => {
  const given = Object.fromEntries([...params].filter(([, v]) => v !== ""));
  const parsed = query.safeParse(given);
  if (!parsed.success) throw new AppError(400, "invalid_input", "Invalid search filters.");
  return search(parsed.data);
});
