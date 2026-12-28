import { z } from "zod";
import { route } from "@/server/api";
import { declineRequest } from "@/server/requests/service";

export const POST = route({ auth: "admin", body: z.object({ reason: z.string().max(300).default("") }) }, ({ user, params, body }) =>
  declineRequest(user, params.id!, body.reason),
);
