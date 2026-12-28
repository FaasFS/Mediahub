"use client";
import { useState } from "react";
import type { EpisodeInfo, SeasonInfo } from "@/lib/types";
import { api } from "@/lib/utils";
import { Notice } from "./ui";

function Season({ mediaId, s }: { mediaId: string; s: SeasonInfo }) {
  const [episodes, setEpisodes] = useState<EpisodeInfo[] | null>(null);
  const [error, setError] = useState("");
  const load = () => {
    if (episodes) return;
    setError("");
    api<{ episodes: EpisodeInfo[] }>(`/media/${encodeURIComponent(mediaId)}/season/${s.number}`).then((r) => setEpisodes(r.episodes), (e: Error) => setError(e.message));
  };
  return (
    <details onToggle={(e) => { if (e.currentTarget.open) load(); }}>
      <summary className="flex items-center gap-3 px-4 py-3 hover:bg-raised">
        <span className="font-medium">{s.name}</span>
        <span className="ml-auto text-sm text-muted tabular-nums">{s.episodes} episodes{s.airDate && `, ${s.airDate.slice(0, 4)}`}</span>
      </summary>
      <div className="border-t border-line">
        {error && <Notice tone="bad" className="m-4">{error}</Notice>}
        {!episodes && !error && <p className="p-4 text-sm text-muted">Loading episodes…</p>}
        {episodes?.length === 0 && <p className="p-4 text-sm text-muted">No episodes announced yet.</p>}
        <ol className="divide-y divide-line">
          {episodes?.map((e) => (
            <li key={e.number} className="flex gap-4 px-4 py-3">
              <span className="w-7 shrink-0 text-right text-sm text-muted tabular-nums">{e.number}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{e.name}</p>
                <p className="text-xs text-muted">{e.airDate ?? "No air date"}{e.runtime && `, ${e.runtime} min`}</p>
                {e.overview && <p className="mt-1 line-clamp-3 max-w-prose text-sm text-muted">{e.overview}</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </details>
  );
}

export const SeasonList = ({ mediaId, seasons }: { mediaId: string; seasons: SeasonInfo[] }) => (
  <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{seasons.map((s) => <Season key={s.number} mediaId={mediaId} s={s} />)}</div>
);
