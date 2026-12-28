import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { parseMediaId } from "@/server/metadata/service";
import { tmdb } from "@/server/metadata/tmdb";

export const GET = route({ auth: "user" }, async ({ params }) => {
  const { type, tmdbId } = parseMediaId(decodeURIComponent(params.id!));
  if (type !== "tv" || !/^\d{1,4}$/.test(params.season!)) throw new AppError(400, "bad_season", "Invalid season.");
  return { episodes: await tmdb.season(tmdbId, Number(params.season)) };
});
