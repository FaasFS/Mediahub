"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { StatusName } from "@/lib/types";
import { api } from "@/lib/utils";
import { Button, Notice, Select } from "./ui";

export function RequestActions({ id, title, status, admin, own, needsReview, anime, sent }: { id: string; title: string; status: StatusName; admin: boolean; own: boolean; needsReview: boolean; anime: boolean; sent: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [route, setRoute] = useState(needsReview ? "" : String(anime));

  const run = async (action: string, body?: unknown) => {
    setBusy(true);
    setError("");
    try {
      await api(`/requests/${id}/${action}`, "POST", body);
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const cancel = () => {
    if (window.confirm(sent ? `Cancel “${title}” and remove it from Radarr/Sonarr? Titles with downloaded files are left alone.` : `Cancel the request for “${title}”?`)) void run("cancel");
  };
  const open = !["AVAILABLE", "CANCELLED", "DECLINED"].includes(status);

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {admin && status === "PENDING" && (
          <>
            <Select aria-label="Route" className="h-8 w-auto text-xs" value={route} onChange={(e) => setRoute(e.target.value)}>
              {needsReview && <option value="" disabled>Choose a route</option>}
              <option value="true">Anime</option><option value="false">Regular</option>
            </Select>
            <Button size="sm" disabled={busy || route === ""} onClick={() => run("approve", needsReview || route !== String(anime) ? { forceAnime: route === "true" } : {})}>Approve</Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => { const reason = window.prompt(`Decline “${title}”? You can add a reason.`, ""); if (reason !== null) void run("decline", { reason }); }}>Decline</Button>
          </>
        )}
        {admin && status === "FAILED" && <Button size="sm" disabled={busy} onClick={() => run("retry")}>Retry</Button>}
        {open && (admin || (own && !sent)) && <Button size="sm" variant="ghost" disabled={busy} onClick={cancel}>Cancel</Button>}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
    </div>
  );
}

/** Refreshes server-rendered data while something is still in progress. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
