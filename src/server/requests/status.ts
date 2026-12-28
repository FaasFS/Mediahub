import type { StatusName } from "@/lib/types";
import type { Movie, QueueRecord, Series } from "../arr/types";

export interface Derived {
  status: Extract<StatusName, "MONITORED" | "SEARCHING" | "DOWNLOADING" | "AVAILABLE" | "FAILED">;
  message: string;
}

const isFailed = (q: QueueRecord) =>
  q.status === "failed" || q.trackedDownloadState === "failed" || q.trackedDownloadState === "failedPending" ||
  q.trackedDownloadState === "importBlocked" || q.trackedDownloadStatus === "error";

const failureText = (q: QueueRecord) =>
  q.errorMessage || q.statusMessages?.flatMap((m) => m.messages).filter(Boolean)[0] || "Reported as failed by the download client";

function fromQueue(queue: QueueRecord[]): Derived | null {
  if (!queue.length) return null;
  const active = queue.filter((q) => !isFailed(q));
  // One bad release among several is not a failure while others are still progressing.
  if (!active.length) return { status: "FAILED", message: `Download failed: ${failureText(queue[0]!)}` };
  const size = active.reduce((n, q) => n + q.size, 0);
  const left = active.reduce((n, q) => n + q.sizeleft, 0);
  return { status: "DOWNLOADING", message: size ? `Downloading (${Math.floor(((size - left) / size) * 100)}%)` : "Downloading" };
}

/** Translates the state in Radarr into a request status. */
export function deriveMovie(m: Movie, queue: QueueRecord[]): Derived {
  if (m.hasFile) return { status: "AVAILABLE", message: "Available in the library" };
  const q = fromQueue(queue.filter((x) => x.movieId === m.id));
  if (q) return q;
  if (m.monitored && m.isAvailable) return { status: "SEARCHING", message: "Released; Radarr is looking for a suitable download" };
  return { status: "MONITORED", message: m.monitored ? "Monitored; waiting for release" : "In Radarr, but not monitored" };
}

/** Same for Sonarr, limited to the requested seasons (empty = all regular seasons). */
export function deriveSeries(s: Series, queue: QueueRecord[], seasons: number[]): Derived {
  const wanted = s.seasons.filter((x) => (seasons.length ? seasons.includes(x.seasonNumber) : x.seasonNumber > 0));
  const have = wanted.reduce((n, x) => n + (x.statistics?.episodeFileCount ?? 0), 0);
  const aired = wanted.reduce((n, x) => n + (x.statistics?.episodeCount ?? 0), 0);
  if (aired > 0 && have >= aired) return { status: "AVAILABLE", message: `All ${aired} aired episodes are available` };
  const q = fromQueue(queue.filter((x) => x.seriesId === s.id && (x.seasonNumber === undefined || !seasons.length || seasons.includes(x.seasonNumber))));
  if (q) return q.status === "DOWNLOADING" ? { ...q, message: `${q.message}, ${have} of ${aired} episodes ready` } : q;
  if (s.monitored && aired > have) return { status: "SEARCHING", message: `${have} of ${aired} aired episodes available; Sonarr is looking for the rest` };
  return { status: "MONITORED", message: s.monitored ? "Monitored; waiting for episodes to air" : "In Sonarr, but not monitored" };
}
