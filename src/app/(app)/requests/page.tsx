import Link from "next/link";
import { QualityBadge, StatusBadge, statusLabel } from "@/components/badges";
import { PosterImage } from "@/components/poster";
import { AutoRefresh, RequestActions } from "@/components/request-actions";
import { Badge, Empty } from "@/components/ui";
import { ACTIVE_STATUSES, type MediaSummary, type StatusName } from "@/lib/types";
import { ago, cn, mediaPath } from "@/lib/utils";
import { requireUser } from "@/server/auth";
import { listRequests } from "@/server/requests/service";

export const metadata = { title: "Requests" };
const FILTERS: [string, string, StatusName[] | undefined][] = [
  ["", "All", undefined], ["PENDING", "Needs approval", ["PENDING"]], ["ACTIVE", "In progress", ACTIVE_STATUSES.filter((s) => s !== "PENDING")],
  ["AVAILABLE", "Available", ["AVAILABLE"]], ["FAILED", "Failed", ["FAILED"]], ["CLOSED", "Closed", ["DECLINED", "CANCELLED"]],
];

export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const user = await requireUser();
  const admin = user.role === "ADMIN";
  const wanted = (await searchParams).status ?? "";
  const active = FILTERS.find((f) => f[0] === wanted) ?? FILTERS[0]!;
  const rows = await listRequests(user, { status: active[2] });
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {rows.some((r) => ACTIVE_STATUSES.includes(r.status)) && <AutoRefresh seconds={15} />}
      <h1 className="text-2xl font-semibold tracking-tight">{admin ? "Requests" : "Your requests"}</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Status">
        {FILTERS.map(([v, l]) => <Link key={v} href={v ? `/requests?status=${v}` : "/requests"} className={cn("rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:text-ink", active[0] === v && "border-accent text-ink")}>{l}</Link>)}
      </nav>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} id={r.id} className="flex scroll-mt-28 gap-4 rounded-xl border border-line bg-surface p-4 target:border-accent">
              <Link href={mediaPath(r.mediaId)} prefetch={false} className="shrink-0"><PosterImage src={(r.media.summary as unknown as MediaSummary).poster} title="" className="w-16 rounded-lg sm:w-20" /></Link>
              <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={mediaPath(r.mediaId)} prefetch={false} className="font-medium hover:text-accent">{r.media.title} <span className="font-normal text-muted">{r.media.year}</span></Link>
                    <StatusBadge status={r.status} /><QualityBadge resolution={r.resolution} /><Badge tone={r.anime ? "anime" : "neutral"}>{r.anime ? "Anime" : "Regular"}</Badge>
                    {r.routeOverridden && <Badge tone="accent">Route overridden</Badge>}
                  </div>
                  <p className="text-sm text-muted">
                    {r.requestedBy?.username ?? "Deleted user"}, {ago(r.createdAt)}. For {r.instance.name}{r.profileName && `, profile “${r.profileName}”`}{r.seasons.length > 0 && `, season ${r.seasons.join(", ")}`}.
                  </p>
                  {r.error && <p className="text-sm text-bad">{r.error}</p>}
                  <details>
                    <summary className="text-xs text-muted hover:text-ink">History{admin && " and routing"}</summary>
                    <ol className="mt-2 space-y-1.5 border-l border-line pl-3 text-xs text-muted">
                      {r.events.map((e) => <li key={e.id}><span className="text-ink">{statusLabel(e.status)}</span>, {ago(e.createdAt)}: {e.message}</li>)}
                    </ol>
                    {admin && <p className="mt-3 max-w-prose text-xs text-muted">Route: {r.routeReason}<br />Quality: {r.qualityReason}</p>}
                  </details>
                </div>
                <RequestActions id={r.id} title={r.media.title} status={r.status} admin={admin} own={r.requestedById === user.id} needsReview={r.needsReview} anime={r.anime} sent={r.arrId !== null} />
              </div>
            </li>
          ))}
        </ul>
      ) : <Empty>{active[0] ? "No requests with this status." : "No requests yet. Search for a title to make the first one."}</Empty>}
    </div>
  );
}
