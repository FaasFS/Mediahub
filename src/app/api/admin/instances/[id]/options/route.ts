import { route } from "@/server/api";
import { connect, listInstances } from "@/server/arr/instances";
import { AppError } from "@/server/errors";

/** Live choices for the request dialog. */
export const GET = route({ auth: "admin" }, async ({ params }) => {
  const i = (await listInstances()).find((x) => x.id === params.id);
  if (!i?.enabled) throw new AppError(409, "instance_disabled", "This instance is not configured or enabled.");
  const c = connect(i);
  const [profiles, folders] = await Promise.all([c.qualityProfiles(), c.rootFolders()]);
  return { profiles: profiles.map((p) => ({ id: p.id, name: p.name })), folders: folders.map((f) => f.path) };
});
