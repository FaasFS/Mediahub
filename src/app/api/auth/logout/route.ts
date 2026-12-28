import { route } from "@/server/api";
import { endSession } from "@/server/auth";

export const POST = route({ auth: "public" }, () => endSession());
