import { route } from "@/server/api";
import { cancelRequest } from "@/server/requests/service";

export const POST = route({ auth: "user" }, ({ user, params }) => cancelRequest(user, params.id!));
