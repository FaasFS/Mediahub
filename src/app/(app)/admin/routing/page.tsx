import Link from "next/link";
import { LEVEL_LABEL } from "@/components/badges";
import { Badge, Empty } from "@/components/ui";
import { ago, mediaPath } from "@/lib/utils";
import { requireAdmin } from "@/server/auth";
import { db } from "@/server/db";

export default async function Page() {
  await requireAdmin();
  const [decisions, overrides] = await Promise.all([
    db.request.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { media: { select: { title: true, year: true } }, instance: { select: { name: true } } } }),
    db.media.findMany({ where: { animeOverride: { not: null } }, orderBy: { updatedAt: "desc" }, take: 200, select: { id: true, title: true, year: true, animeOverride: true, animeLevel: true, overrideReason: true } }),
  ]);
  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent routing decisions</h2>
        {decisions.length ? (
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="p-3 font-medium">Title</th><th className="p-3 font-medium">Destination</th><th className="p-3 font-medium">Why</th><th className="p-3 font-medium">When</th></tr></thead>
              <tbody className="divide-y divide-line">
                {decisions.map((d) => (
                  <tr key={d.id} className="align-top">
                    <td className="p-3"><Link prefetch={false} href={mediaPath(d.mediaId)} className="font-medium hover:text-accent">{d.media.title}</Link> <span className="text-muted">{d.media.year}</span></td>
                    <td className="p-3">{d.instance.name}{d.routeOverridden && <Badge tone="accent" className="ml-2">Overridden</Badge>}{d.needsReview && <Badge tone="accent" className="ml-2">Needs review</Badge>}</td>
                    <td className="p-3 text-muted">{d.routeReason}</td><td className="p-3 whitespace-nowrap text-muted">{ago(d.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No requests have been routed yet.</Empty>}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Corrected classifications</h2>
        {overrides.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {overrides.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
                <Link prefetch={false} href={mediaPath(o.id)} className="font-medium hover:text-accent">{o.title} <span className="font-normal text-muted">{o.year}</span></Link>
                <Badge tone={o.animeOverride ? "anime" : "neutral"}>{o.animeOverride ? "Anime" : "Not anime"}</Badge>
                <span className="text-muted">Automatic result: {o.animeLevel ? LEVEL_LABEL[o.animeLevel].toLowerCase() : "none"}{o.overrideReason && `. ${o.overrideReason}`}</span>
              </li>
            ))}
          </ul>
        ) : <Empty>No corrections. You can correct a title on its details page.</Empty>}
      </section>
    </div>
  );
}
