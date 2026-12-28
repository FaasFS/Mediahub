import Link from "next/link";
import { InstanceForm, SyncButton } from "@/components/admin-forms";
import { Notice } from "@/components/ui";
import { listInstances, publicInstance } from "@/server/arr/instances";
import { requireAdmin } from "@/server/auth";
import { tmdb } from "@/server/metadata/tmdb";
import { tvdb } from "@/server/metadata/tvdb";

export default async function Page() {
  await requireAdmin();
  const [instances, hasTmdb, hasTvdb] = await Promise.all([listInstances(), tmdb.enabled(), tvdb.enabled()]);
  const link = <Link href="/admin/keys" className="underline underline-offset-2">Add a key</Link>;
  return (
    <div className="space-y-6">
      {!hasTmdb && <Notice tone="bad">There is no TMDB key. Search and discovery do not work without it. {link}</Notice>}
      {!hasTvdb && <Notice>There is no TVDB key. Everything works, but alias search and anime detection are slightly weaker. {link}</Notice>}
      <SyncButton />
      <div className="grid items-start gap-6 xl:grid-cols-2">{instances.map((i) => <InstanceForm key={i.id} i={publicInstance(i)} />)}</div>
    </div>
  );
}
