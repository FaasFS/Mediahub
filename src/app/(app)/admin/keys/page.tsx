import Link from "next/link";
import { KeyServiceForm } from "@/components/api-keys-form";
import { KEY_SERVICES, type ServiceId } from "@/lib/api-keys";
import { requireAdmin } from "@/server/auth";
import { getKeyStates } from "@/server/keys";

const COLUMNS: ServiceId[][] = [["tmdb", "tvdb", "mal"], ["anilist", "anthropic", "imdb"]];

export default async function Page() {
  await requireAdmin();
  const states = await getKeyStates();
  const link = "text-accent underline underline-offset-2";
  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted">
        Changes apply at once, without a restart. Keys are stored encrypted and never shown again in full. Radarr and Sonarr keys are under <Link href="/admin" className={link}>Instances</Link>; Telegram, Discord and email are under <Link href="/admin/notifications" className={link}>Notifications</Link>.
      </p>
      {/* Two separate stacks: in a shared grid, a short card beside a tall one leaves a hole. */}
      <div className="grid max-w-3xl items-start gap-6 xl:max-w-none xl:grid-cols-2">
        {COLUMNS.map((ids) => (
          <div key={ids[0]} className="min-w-0 space-y-6">
            {ids.map((id) => <KeyServiceForm key={id} service={KEY_SERVICES.find((s) => s.id === id)!} states={states} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
