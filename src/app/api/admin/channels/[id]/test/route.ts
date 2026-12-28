import { route } from "@/server/api";
import { env } from "@/server/env";
import { deliver } from "@/server/notifications/service";

export const POST = route({ auth: "admin", perMinute: 6 }, ({ params }) =>
  deliver(params.id!, { title: "Test notification", body: "Unified Media Hub can reach you here.", link: env().APP_URL }),
);
