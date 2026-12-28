import { ChannelForm } from "@/components/admin-forms";
import { requireAdmin } from "@/server/auth";
import { listChannels } from "@/server/notifications/service";

export default async function Page() {
  await requireAdmin();
  return <div className="space-y-4"><p className="text-sm text-muted">In-app notifications are always on. Add channels to be reached elsewhere.</p><div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">{(await listChannels()).map((c) => <ChannelForm key={c.id} c={c} />)}</div></div>;
}
