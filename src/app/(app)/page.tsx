import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { QualityBadge, StatusBadge } from "@/components/badges";
import { InstanceTile } from "@/components/instance-tile";
import { PosterImage, PosterRow } from "@/components/poster";
import { SearchBar } from "@/components/search-bar";
import { Empty, Notice } from "@/components/ui";
import type { MediaSummary } from "@/lib/types";
import { ago, mediaPath } from "@/lib/utils";
import { listInstances, publicInstance } from "@/server/arr/instances";
import { requireUser } from "@/server/auth";
import { discoveryRow, instanceCounts, recentlyAdded, type QueueEntry } from "@/server/dashboard";
import { messageOf } from "@/server/errors";
import { listRequests, type RequestRow } from "@/server/requests/service";

function Section({ title, href, children }: { title: string; href?: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {href && <Link href={href} className="text-sm text-muted hover:text-ink">View all</Link>}
      </div>
      {children}
    </section>
  );
}

async function Discovery({ kind, title }: { kind: "released" | "upcoming" | "anime"; title: string }) {
  try {
    const items = await discoveryRow(kind);
    return items.length ? <Section title={title}><PosterRow items={items} /></Section> : null;
  } catch (e) {
    return <Section title={title}><Notice>{messageOf(e)}</Notice></Section>;
  }
}

function RequestList({ rows }: { rows: RequestRow[] }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={`/requests#${r.id}`} className="flex items-center gap-3 p-3 hover:bg-raised">
            <PosterImage src={(r.media.summary as unknown as MediaSummary).poster} title="" className="w-10 shrink-0 rounded-md" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{r.media.title}</span>
              <span className="block truncate text-xs text-muted">{r.error ?? `${r.instance.name}, ${ago(r.createdAt)}`}</span>
            </span>
            <QualityBadge resolution={r.resolution} />
            <StatusBadge status={r.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

const Loading = () => <div className="h-72 animate-pulse rounded-xl bg-surface" />;

export default async function Home() {
  const user = await requireUser();
  const [instances, counts, requests, attention, added] = await Promise.all([
    listInstances(), instanceCounts(), listRequests(user, { take: 6 }), listRequests(user, { status: ["PENDING", "FAILED"], take: 12 }), recentlyAdded(),
  ]);
  const pending = attention.filter((r) => r.status === "PENDING");
  const failed = attention.filter((r) => r.status === "FAILED");
  const downloads = instances.flatMap((i) => (i.enabled ? ((i.queue as unknown as QueueEntry[] | null) ?? []).map((q) => ({ ...q, instance: i.name })) : []));

  return (
    <div className="space-y-12">
      <section className="mx-auto max-w-3xl pt-10 pb-2 text-center sm:pt-16">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight sm:text-4xl">What do you want to watch?</h1>
        <Suspense><SearchBar hero /></Suspense>
      </section>

      {user.role === "ADMIN" && !instances.some((i) => i.enabled) && (
        <Notice tone="accent">No Radarr or Sonarr instance is connected yet. <Link href="/admin" className="font-medium underline">Connect your instances</Link> to start requesting.</Notice>
      )}

      {(pending.length > 0 || failed.length > 0) && (
        <div className="grid items-start gap-8 lg:grid-cols-2">
          {pending.length > 0 && <Section title="Waiting for approval" href="/requests?status=PENDING"><RequestList rows={pending} /></Section>}
          {failed.length > 0 && <Section title="Failed requests" href="/requests?status=FAILED"><RequestList rows={failed} /></Section>}
        </div>
      )}

      <Section title="Instances">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {instances.map((i) => <InstanceTile key={i.id} i={publicInstance(i)} count={counts[i.id]} downloading={i.enabled ? ((i.queue as unknown[] | null)?.length ?? 0) : 0} />)}
        </div>
      </Section>

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Section title="Recently requested" href="/requests">
          {requests.length ? <RequestList rows={requests} /> : <Empty>No requests yet. Search for a title to make the first one.</Empty>}
        </Section>
        <Section title="Downloading now">
          {downloads.length ? (
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {downloads.slice(0, 6).map((d, n) => (
                <li key={n} className="space-y-2 p-3">
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate" title={d.title}>{d.title}</span><span className="shrink-0 text-muted tabular-nums">{d.percent}%</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full bg-info" style={{ width: `${d.percent}%` }} /></div>
                  <p className="text-xs text-muted">{d.instance}{d.timeleft && `, ${d.timeleft} left`}</p>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing is downloading.</Empty>}
        </Section>
      </div>

      {added.length > 0 && (
        <Section title="Recently added" href="/library">
          <div className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4 py-1 sm:-mx-6 sm:px-6">
            {added.map((l) => {
              const card = <><PosterImage src={l.poster} title={l.title} className="ring-1 ring-line" /><p className="mt-2 truncate text-sm font-medium">{l.title}</p><p className="truncate text-xs text-muted">{l.instance.name}</p></>;
              const cls = "w-36 shrink-0 sm:w-44";
              return l.tmdbId ? <Link key={`${l.instanceId}-${l.arrId}`} prefetch={false} href={mediaPath(`${l.type === "MOVIE" ? "movie" : "tv"}:${l.tmdbId}`)} className={cls}>{card}</Link> : <div key={`${l.instanceId}-${l.arrId}`} className={cls}>{card}</div>;
            })}
          </div>
        </Section>
      )}
      <Suspense fallback={<Loading />}><Discovery kind="released" title="Recently released" /></Suspense>
      <Suspense fallback={<Loading />}><Discovery kind="upcoming" title="Popular upcoming releases" /></Suspense>
      <Suspense fallback={<Loading />}><Discovery kind="anime" title="Anime releases" /></Suspense>
    </div>
  );
}
