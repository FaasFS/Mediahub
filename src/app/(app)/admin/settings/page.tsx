import { SettingsForm } from "@/components/admin-forms";
import { requireAdmin } from "@/server/auth";
import { advisor } from "@/server/quality/advisor";
import { getSettings } from "@/server/settings";

export default async function Page() {
  await requireAdmin();
  return <SettingsForm settings={await getSettings()} aiConfigured={await advisor.enabled()} />;
}
