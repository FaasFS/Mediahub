import { z } from "zod";
import { route } from "@/server/api";
import { approveRequest } from "@/server/requests/service";

const body = z.object({ forceAnime: z.boolean().optional(), qualityProfileId: z.number().int().positive().optional() });
export const POST = route({ auth: "admin", body }, ({ user, params, body }) => approveRequest(user, params.id!, body));
