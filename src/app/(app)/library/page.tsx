import Link from "next/link";
import { PosterImage } from "@/components/poster";
import { Badge, Button, Empty } from "@/components/ui";
import { cn, mediaPath } from "@/lib/utils";
import { listInstances } from "@/server/arr/instances";
import { db } from "@/server/db";

export const metadata = { title: "Library" };
const SIZE = 60;

export default async function Page({ searchParams }: { searchParams: Promise<{ instance?: string; page?: string }> }) {
  const p = await searchParams;
  const instances = await listInstances();
  const active = instances.find((i) => i.id === p.instance)?.id;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(p.page ?? "1", 10) || 1));
  const where = { instanceId: active };
  const [items, total] = await Promise.all([
    db.libraryItem.findMany({ where, orderBy: [{ title: "asc" }, { arrId: "asc" }], skip: (page - 1) * SIZE, take: SIZE }),
    db.libraryItem.count({ where }),
  ]);
  const href = (o: { instance?: string; page?: number }) => `/library?${new URLSearchParams({ ...(o.instance && { instance: o.instance }), ...(o.page && { page: String(o.page) }) })}`;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Library <span className="text-base font-normal text-muted tabular-nums">{total} titles</span></h1>
      <nav className="flex flex-wrap gap-2" aria-label="Instance">
        {[{ id: undefined, name: "All" }, ...instances].map((i) => (
          <Link key={i.id ?? "all"} href={href({ instance: i.id })} className={cn("rounded-lg border border-line px-3 py-1.5 text-sm text-muted hover:text-ink", active === i.id && "border-accent text-ink")}>{i.name}</Link>
        ))}
      </nav>
      {items.length ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {items.map((l) => {
            const body = (
              <>
                <PosterImage src={l.poster} title={l.title} className="ring-1 ring-line" />
                <p className="mt-2 truncate text-sm font-medium">{l.title}</p>
                <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">{l.year ?? ""}<Badge tone={l.hasFile ? "ok" : "neutral"}>{l.hasFile ? (l.quality ?? `${l.percent}%`) : "Missing"}</Badge></p>
              </>
            );
            const key = `${l.instanceId}-${l.arrId}`;
            return l.tmdbId ? <Link key={key} prefetch={false} href={mediaPath(`${l.type === "MOVIE" ? "movie" : "tv"}:${l.tmdbId}`)}>{body}</Link> : <div key={key}>{body}</div>;
          })}
        </div>
      ) : <Empty>Nothing here yet. Titles appear after the first sync of a connected instance.</Empty>}
      {total > SIZE && (
        <div className="flex items-center justify-center gap-4 text-sm text-muted">
          {page > 1 && <Button asChild variant="secondary"><Link href={href({ instance: active, page: page - 1 })}>Previous</Link></Button>}
          <span className="tabular-nums">Page {page} of {Math.ceil(total / SIZE)}</span>
          {page * SIZE < total && <Button asChild variant="secondary"><Link href={href({ instance: active, page: page + 1 })}>Next</Link></Button>}
        </div>
      )}
    </div>
  );
}
