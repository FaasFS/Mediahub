"use client";
import { useState } from "react";
import type { KeyField, KeyName, KeyService, KeyState, KeyStates } from "@/lib/api-keys";
import { api } from "@/lib/utils";
import { useAction } from "./admin-forms";
import { Badge, Button, Card, Check, Input, Notice } from "./ui";

function describe(s: KeyState): string {
  if (s.unreadable) return "Saved, but it cannot be read. Enter it again.";
  if (s.source === "removed") return "Removed. The value in the settings file is ignored.";
  if (s.source === "none") return "Not set";
  return `${s.source === "saved" ? "Saved here" : "From the settings file"}${s.preview ? `, ends in ${s.preview}` : ""}`;
}

export function KeyServiceForm({ service, states }: { service: KeyService; states: KeyStates }) {
  const [typed, setTyped] = useState<Partial<Record<KeyName, string>>>({});
  const { busy, run, note } = useAction();
  const set = Object.fromEntries(Object.entries(typed).filter(([, v]) => v.trim()));
  const active = (n: KeyName) => ["saved", "file"].includes(states[n].source) && !states[n].unreadable;
  const change = (body: { remove?: KeyName[]; reset?: KeyName[]; set?: object }, done: string) =>
    run(async () => { await api("/admin/keys", "PUT", { set: {}, ...body }); setTyped({}); return done; });

  if (service.fields[0]!.toggle) {
    const f = service.fields[0]!;
    return (
      <Card className="space-y-5">
        <Heading service={service} on={states[f.name].preview === "true"} />
        <Check label={f.label} disabled={busy} checked={states[f.name].preview === "true"} onChange={(e) => void change({ set: { [f.name]: String(e.target.checked) } }, e.target.checked ? "Switched on. The first import takes a few minutes." : "Switched off")} />
        {note}
      </Card>
    );
  }

  const field = (f: KeyField) => {
    const s = states[f.name];
    return (
      <div key={f.name} className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <label htmlFor={f.name} className="text-sm font-medium">{f.label}</label>
          <span className="flex flex-wrap items-baseline gap-x-3 text-xs text-muted">
            <span className={s.unreadable ? "text-bad" : undefined}>{f.secret ? describe(s) : describe({ ...s, preview: null })}</span>
            {(active(f.name) || s.unreadable) && <TextButton disabled={busy} label={`Remove ${service.label} ${f.label}`} onClick={() => { if (window.confirm(`Remove the ${service.label} ${f.label}?`)) void change({ remove: [f.name] }, "Removed"); }}>Remove</TextButton>}
            {s.inFile && s.source !== "file" && <TextButton disabled={busy} onClick={() => void change({ reset: [f.name] }, "Using the settings file again")}>Use the settings file</TextButton>}
          </span>
        </div>
        <Input id={f.name} aria-describedby={f.hint && `${f.name}-hint`} type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} value={typed[f.name] ?? (f.secret ? "" : (s.preview ?? ""))} placeholder={active(f.name) ? "Leave blank to keep it" : ""}
          onChange={(e) => setTyped({ ...typed, [f.name]: e.target.value })} />
        {f.hint && <p id={`${f.name}-hint`} className="text-xs break-words text-muted">{f.hint}</p>}
      </div>
    );
  };
  const clientId = (typed.ANILIST_CLIENT_ID ?? states.ANILIST_CLIENT_ID.preview ?? "").trim();

  return (
    <Card>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void change({ set }, "Saved"); }}>
        <Heading service={service} on={active(service.id === "anilist" ? "ANILIST_TOKEN" : service.fields[0]!.name)} />
        {service.fields.map(field)}
        {service.id === "anilist" && /^\d+$/.test(clientId) && (
          <Notice>
            <a className="text-accent underline underline-offset-2" target="_blank" rel="noreferrer" href={`https://anilist.co/api/v2/oauth/authorize?client_id=${clientId}&response_type=token`}>Sign in to AniList</a> and approve the client. Then copy the token you get into the field above.
          </Notice>
        )}
        {note}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !Object.keys(set).length}>Save</Button>
          <Button variant="secondary" disabled={busy} onClick={() => run(async () => (await api<{ message: string }>(`/admin/keys/${service.id}/test`, "POST", { set })).message)}>Test</Button>
        </div>
      </form>
    </Card>
  );
}

const TextButton = (p: { disabled: boolean; label?: string; onClick: () => void; children: string }) => (
  <button type="button" disabled={p.disabled} aria-label={p.label} onClick={p.onClick} className="text-ink underline underline-offset-2 hover:text-accent disabled:opacity-50">{p.children}</button>
);

function Heading({ service: s, on }: { service: KeyService; on: boolean }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{s.label}</h2><Badge tone={on ? "ok" : s.need === "Required" ? "bad" : "neutral"}>{on ? "In use" : s.need}</Badge></div>
      <p className="text-sm leading-relaxed text-muted">
        {s.about}
        {s.link && <>{" "}<a href={s.link[1]} target="_blank" rel="noreferrer" className="whitespace-nowrap text-accent underline underline-offset-2">{s.link[0]}</a></>}
      </p>
    </div>
  );
}
