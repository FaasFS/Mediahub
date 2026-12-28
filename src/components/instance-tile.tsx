import type { PublicInstance } from "@/server/arr/instances";
import { ago, cn } from "@/lib/utils";

export function instanceState(i: PublicInstance): { label: string; tone: string } {
  if (!i.url || !i.hasApiKey) return { label: "Not configured", tone: "bg-muted" };
  if (!i.enabled) return { label: "Disabled", tone: "bg-muted" };
  if (i.lastError) return { label: "Unreachable", tone: "bg-bad" };
  return i.lastOkAt ? { label: "Connected", tone: "bg-ok" } : { label: "Not checked yet", tone: "bg-accent" };
}

export function InstanceTile({ i, count, downloading }: { i: PublicInstance; count?: { total: number; available: number }; downloading: number }) {
  const s = instanceState(i);
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium">{i.name}</p>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted"><span className={cn("size-2 rounded-full", s.tone)} />{s.label}</span>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{count?.available ?? 0}<span className="ml-1.5 text-sm font-normal text-muted">of {count?.total ?? 0} available</span></p>
      <p className="mt-1 text-xs text-muted">
        {i.lastError && i.enabled ? <span className="text-bad">{i.lastError}</span> : <>{downloading ? `${downloading} downloading` : "Nothing downloading"}{i.lastSyncAt && `, synced ${ago(i.lastSyncAt)}`}</>}
      </p>
    </div>
  );
}
