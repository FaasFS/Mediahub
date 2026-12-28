import { route } from "@/server/api";
import { getDetails } from "@/server/metadata/service";

export const POST = route({ auth: "admin", perMinute: 20 }, async ({ params }) => {
  await getDetails(decodeURIComponent(params.id!), { force: true });
});
