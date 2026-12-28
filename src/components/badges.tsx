import type { AnimeLevelName, LibraryState, StatusName } from "@/lib/types";
import { Badge, type Tone } from "./ui";

export const LEVEL_LABEL: Record<AnimeLevelName, string> = {
  DEFINITELY: "Definitely anime", LIKELY: "Likely anime", POSSIBLY: "Possibly anime", NOT: "Not anime",
};

const STATUS: Record<StatusName, [string, Tone]> = {
  PENDING: ["Needs approval", "accent"], APPROVED: ["Approved", "info"], SENT: ["Sent", "info"], MONITORED: ["Monitored", "info"],
  SEARCHING: ["Searching", "info"], DOWNLOADING: ["Downloading", "info"], AVAILABLE: ["Available", "ok"], FAILED: ["Failed", "bad"],
  DECLINED: ["Declined", "neutral"], CANCELLED: ["Cancelled", "neutral"],
};
export const statusLabel = (s: StatusName) => STATUS[s][0];
export const StatusBadge = ({ status, className }: { status: StatusName; className?: string }) => (
  <Badge tone={STATUS[status][1]} className={className}>{STATUS[status][0]}</Badge>
);

export function KindBadge({ level }: { level: AnimeLevelName }) {
  if (level === "NOT") return <Badge>Regular</Badge>;
  return <Badge tone="anime">{level === "POSSIBLY" ? "Anime?" : "Anime"}</Badge>;
}

export const QualityBadge = ({ resolution }: { resolution: number }) => (
  <Badge tone={resolution === 2160 ? "accent" : "neutral"} className="font-semibold tabular-nums">{resolution === 2160 ? "4K" : `${resolution}p`}</Badge>
);

/** The single state worth showing on a poster. */
export function posterState(library: LibraryState[], request: { status: StatusName } | null): { label: string; tone: Tone } | null {
  const l = library.find((x) => x.hasFile) ?? library[0];
  if (l?.hasFile) return { label: l.percent < 100 ? `${l.percent}% available` : "Available", tone: "ok" };
  if (request) return { label: STATUS[request.status][0], tone: STATUS[request.status][1] };
  return l ? { label: "In library", tone: "info" } : null;
}
