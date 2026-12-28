import { route } from "@/server/api";
import { AppError } from "@/server/errors";
import { enqueueMaintenance } from "@/server/queue";

export const POST = route({ auth: "admin", perMinute: 6 }, async () => {
  try {
    await enqueueMaintenance("library-sync");
    await enqueueMaintenance("status-sync");
  } catch {
    throw new AppError(503, "queue_down", "The job queue (Redis) is unavailable.");
  }
});
