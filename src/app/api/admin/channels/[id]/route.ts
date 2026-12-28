import { z } from "zod";
import { route } from "@/server/api";
import { audit } from "@/server/audit";
import { saveChannel } from "@/server/notifications/service";

const body = z.object({ enabled: z.boolean(), events: z.array(z.string()).max(20), config: z.record(z.string(), z.union([z.string().max(500), z.number()])) });

export const PUT = route({ auth: "admin", body }, async ({ user, params, body }) => {
  await saveChannel(params.id!, body);
  await audit(user, "channel.update", params.id, { enabled: body.enabled, events: body.events });
});
