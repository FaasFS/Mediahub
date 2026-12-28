"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SeasonInfo, StatusName } from "@/lib/types";
import { api } from "@/lib/utils";
import { StatusBadge } from "./badges";
import { Button, Check, Field, Notice, Select } from "./ui";

interface Props {
  mediaId: string;
  type: "movie" | "tv";
  admin: boolean;
  isAnime: boolean;
  needsReview: boolean;
  destination: string;
  destinationReady: boolean;
  slots: { anime: string; regular: string };
  resolution: number;
  seasons: SeasonInfo[];
  library: { instanceName: string; hasFile: boolean; percent: number; quality: string | null }[];
  request: { id: string; status: StatusName } | null;
}

export function RequestPanel(p: Props) {
  const router = useRouter();
  const regular = p.seasons.filter((s) => s.number > 0);
  const [picked, setPicked] = useState<number[]>(regular.map((s) => s.number));
  const [route, setRoute] = useState<"auto" | "anime" | "regular">("auto");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<{ profiles: { id: number; name: string }[]; folders: string[] } | null>(null);
  const [profile, setProfile] = useState("");
  const [folder, setFolder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [optionsError, setOptionsError] = useState("");

  const anime = route === "auto" ? p.isAnime : route === "anime";
  const slot = anime ? p.slots.anime : p.slots.regular;
  useEffect(() => {
    if (!open) return;
    let live = true;
    setOptions(null); setProfile(""); setFolder(""); setOptionsError("");
    api<NonNullable<typeof options>>(`/admin/instances/${slot}/options`).then((o) => live && setOptions(o), (e: Error) => live && setOptionsError(e.message));
    return () => { live = false; };
  }, [open, slot]);

  if (p.library.length)
    return (
      <div className="space-y-2">
        {p.library.map((l) => (
          <Notice key={l.instanceName} tone={l.hasFile ? "ok" : "neutral"}>
            {l.hasFile ? (l.percent < 100 ? `${l.percent}% available` : "Available") : "Monitored, waiting for a download"} in {l.instanceName}{l.quality && `, ${l.quality}`}
          </Notice>
        ))}
        {p.request && <Link href={`/requests#${p.request.id}`} className="block text-sm text-muted underline hover:text-ink">View the request</Link>}
      </div>
    );
  if (p.request && p.request.status !== "FAILED")
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-line p-3">
        <span className="flex items-center gap-2 text-sm">Requested <StatusBadge status={p.request.status} /></span>
        <Button asChild variant="secondary" size="sm"><Link href={`/requests#${p.request.id}`}>View request</Link></Button>
      </div>
    );

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/requests", "POST", {
        mediaId: p.mediaId,
        ...(p.type === "tv" && { seasons: picked }),
        ...(route !== "auto" && { forceAnime: route === "anime" }),
        ...(profile && { qualityProfileId: Number(profile) }),
        ...(folder && { rootFolder: folder }),
      });
      router.refresh();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      {p.type === "tv" && regular.length > 1 && (
        <fieldset>
          <legend className="mb-2 flex w-full items-center justify-between text-sm font-medium">
            Seasons
            <button type="button" className="text-xs font-normal text-muted underline hover:text-ink" onClick={() => setPicked(picked.length === regular.length ? [] : regular.map((s) => s.number))}>
              {picked.length === regular.length ? "Select none" : "Select all"}
            </button>
          </legend>
          <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
            {regular.map((s) => {
              const on = picked.includes(s.number);
              return (
                <button key={s.number} type="button" aria-pressed={on} aria-label={`Season ${s.number}`} onClick={() => setPicked(on ? picked.filter((n) => n !== s.number) : [...picked, s.number])}
                  className={`h-9 min-w-9 rounded-lg border px-2 text-sm tabular-nums ${on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-ink"}`}>{s.number}</button>
              );
            })}
          </div>
        </fieldset>
      )}
      {p.needsReview && route === "auto" && <Notice tone="accent">It is unclear whether this is anime. {p.admin ? "Choose a route below, or it will wait for review." : "An administrator will confirm where it belongs."}</Notice>}
      {!p.destinationReady && route === "auto" && <Notice tone="bad">{p.destination} is not connected, so this cannot be requested yet.</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button className="h-12 w-full text-base" onClick={submit} disabled={busy || (p.type === "tv" && !picked.length && regular.length > 0) || (!p.destinationReady && route === "auto")}>
        {busy ? "Requesting…" : p.request?.status === "FAILED" ? "Request again" : `Request in ${p.resolution === 2160 ? "4K" : `${p.resolution}p`}`}
      </Button>
      {route === "auto" && !p.needsReview && <p className="text-center text-xs text-muted">Goes to {p.destination}</p>}
      {p.admin && (
        <div className="border-t border-line pt-3">
          <button type="button" aria-expanded={open} className="text-sm text-muted hover:text-ink" onClick={() => setOpen(!open)}>{open ? "Hide options" : "Change route or quality"}</button>
          {open && (
            <div className="mt-3 space-y-3">
              <Field label="Route">
                <Select value={route} onChange={(e) => setRoute(e.target.value as typeof route)}>
                  <option value="auto">Automatic</option><option value="anime">Anime instance</option><option value="regular">Regular instance</option>
                </Select>
              </Field>
              {optionsError ? <Notice tone="bad">{optionsError}</Notice> : (
                <>
                  <Field label="Quality profile"><Select value={profile} onChange={(e) => setProfile(e.target.value)} disabled={!options}><option value="">Recommended</option>{options?.profiles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
                  <Field label="Root folder"><Select value={folder} onChange={(e) => setFolder(e.target.value)} disabled={!options}><option value="">Instance default</option>{options?.folders.map((x) => <option key={x}>{x}</option>)}</Select></Field>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const HDR = ["Dolby Vision", "HDR10+", "HDR10"];

export function ClassificationEditor({ mediaId, override, reason }: { mediaId: string; override: boolean | null; reason: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(override === null ? "" : String(override));
  const [why, setWhy] = useState(reason ?? "");
  const [message, setMessage] = useState<{ tone: "bad" | "ok"; text: string } | null>(null);
  const save = async () => {
    try {
      await api(`/media/${encodeURIComponent(mediaId)}/classification`, "PUT", { override: value === "" ? null : value === "true", reason: why });
      setMessage({ tone: "ok", text: "Saved" });
      router.refresh();
    } catch (e) { setMessage({ tone: "bad", text: (e as Error).message }); }
  };
  return (
    <details className="mt-4 border-t border-line pt-3">
      <summary className="text-sm text-muted hover:text-ink">Correct this classification</summary>
      <div className="mt-3 space-y-3">
        <Select aria-label="Classification" value={value} onChange={(e) => setValue(e.target.value)}><option value="">Automatic</option><option value="true">This is anime</option><option value="false">This is not anime</option></Select>
        <input aria-label="Reason" placeholder="Reason (optional)" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm" />
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <Button variant="secondary" onClick={save}>Save</Button>
      </div>
    </details>
  );
}

export function SourceSpecEditor({ mediaId, spec }: { mediaId: string; spec: { native4k: boolean | null; masterNote: string | null; hdrFormats: string[]; sourceUrl: string | null } | null }) {
  const router = useRouter();
  const [native, setNative] = useState(spec?.native4k == null ? "" : String(spec.native4k));
  const [note, setNote] = useState(spec?.masterNote ?? "");
  const [hdr, setHdr] = useState<string[]>(spec?.hdrFormats ?? []);
  const [url, setUrl] = useState(spec?.sourceUrl ?? "");
  const [message, setMessage] = useState<{ tone: "bad" | "ok"; text: string } | null>(null);
  const run = async (method: "PUT" | "DELETE") => {
    try {
      await api(`/media/${encodeURIComponent(mediaId)}/source-spec`, method, { native4k: native === "" ? null : native === "true", masterNote: note, hdrFormats: hdr, sourceUrl: url });
      setMessage({ tone: "ok", text: method === "PUT" ? "Saved" : "Removed" });
      router.refresh();
    } catch (e) { setMessage({ tone: "bad", text: (e as Error).message }); }
  };
  return (
    <details className="mt-4 border-t border-line pt-3">
      <summary className="text-sm text-muted hover:text-ink">Add verified source information</summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Native 4K master"><Select value={native} onChange={(e) => setNative(e.target.value)}><option value="">Unknown</option><option value="true">Yes</option><option value="false">No, upscaled</option></Select></Field>
        <Field label="Master details"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. 4K digital intermediate" className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm" /></Field>
        <Field label="Where this comes from"><input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" className="h-10 w-full rounded-lg border border-line bg-bg px-3 text-sm" /></Field>
        <fieldset className="space-y-2"><legend className="text-sm font-medium">HDR formats</legend>{HDR.map((f) => <Check key={f} label={f} checked={hdr.includes(f)} onChange={(e) => setHdr(e.target.checked ? [...hdr, f] : hdr.filter((x) => x !== f))} />)}</fieldset>
      </div>
      {message && <Notice tone={message.tone} className="mt-3">{message.text}</Notice>}
      <div className="mt-3 flex gap-2"><Button variant="secondary" onClick={() => run("PUT")}>Save</Button>{spec && <Button variant="ghost" onClick={() => run("DELETE")}>Remove</Button>}</div>
    </details>
  );
}
