import { route } from "@/server/api";
import { retryRequest } from "@/server/requests/service";

export const POST = route({ auth: "admin" }, ({ user, params }) => retryRequest(user, params.id!));
