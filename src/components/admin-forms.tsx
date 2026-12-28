"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { EVENTS } from "@/lib/events";
import { api, cn } from "@/lib/utils";
import type { PublicInstance } from "@/server/arr/instances";
import type { listChannels } from "@/server/notifications/service";
import type { Settings } from "@/server/settings";
import { instanceState } from "./instance-tile";
import { Badge, Button, Card, Check, Field, Input, Notice, Select } from "./ui";

type Message = { tone: "bad" | "ok"; text: string } | null;

/** Shared save/test plumbing: one busy flag and one message per form. */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const run = async (work: () => Promise<string | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage({ tone: "ok", text: (await work()) ?? "Saved" });
      router.refresh();
    } catch (e) { setMessage({ tone: "bad", text: (e as Error).message }); }
    setBusy(false);
  };
  return { busy, run, note: message && <Notice tone={message.tone}>{message.text}</Notice> };
}

interface Options {
  version: string;
  profiles: { id: number; name: string; max: number }[];
  folders: { path: string; accessible: boolean; freeSpace: number | null }[];
  languages: { id: number; name: string }[];
}

export function InstanceForm({ i }: { i: PublicInstance }) {
  const [v, setV] = useState({
    name: i.name, url: i.url, apiKey: "", enabled: i.enabled, defaultProfileId: i.defaultProfileId, profile2160: i.profile2160, profile1080: i.profile1080, profile720: i.profile720,
    languageProfileId: i.languageProfileId, rootFolder: i.rootFolder, monitored: i.monitored, searchOnAdd: i.searchOnAdd, minimumAvailability: i.minimumAvailability,
  });
  const [options, setOptions] = useState<Options | null>(null);
  const { busy, run, note } = useAction();
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }));
  const state = instanceState(i);
  const app = i.slot.app;

  const test = () => run(async () => {
    const o = await api<Options>(`/admin/instances/${i.id}/test`, "POST", { url: v.url, apiKey: v.apiKey });
    setOptions(o);
    if (!v.rootFolder && o.folders.length === 1) set({ rootFolder: o.folders[0]!.path });
    return `Connected to ${app} ${o.version}. Quality profiles: ${o.profiles.length}. Root folders: ${o.folders.length}.`;
  });
  const profile = (key: "defaultProfileId" | "profile2160" | "profile1080" | "profile720", label: string, empty: string) => (
    <Field label={label}>
      <Select value={v[key] ?? ""} disabled={!options} onChange={(e) => set({ [key]: e.target.value ? Number(e.target.value) : null })}>
        <option value="">{empty}</option>
        {!options && v[key] !== null && <option value={v[key]!}>Saved profile #{v[key]}</option>}
        {options?.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.max ? ` (up to ${p.max}p)` : ""}</option>)}
      </Select>
    </Field>
  );

  return (
    <Card>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/admin/instances/${i.id}`, "PUT", v); set({ apiKey: "" }); }); }}>
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="font-semibold">{i.slot.label}</h2><p className="text-xs text-muted">{app}{i.version && ` ${i.version}`}</p></div>
          <span className="flex items-center gap-1.5 text-xs text-muted"><span className={cn("size-2 rounded-full", state.tone)} />{state.label}</span>
        </div>
        {i.lastError && i.enabled && <Notice tone="bad">{i.lastError}</Notice>}
        <Field label="Name"><Input value={v.name} onChange={(e) => set({ name: e.target.value })} required maxLength={60} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="URL"><Input value={v.url} onChange={(e) => set({ url: e.target.value })} placeholder={app === "Radarr" ? "http://192.168.1.10:7878" : "http://192.168.1.10:8989"} inputMode="url" /></Field>
          <Field label="API key" hint={`In ${app}: Settings, General`}><Input type="password" autoComplete="off" value={v.apiKey} onChange={(e) => set({ apiKey: e.target.value })} placeholder={i.hasApiKey ? "Saved. Leave blank to keep it" : ""} /></Field>
        </div>
        <Button variant="secondary" onClick={test} disabled={busy || !v.url}>Test connection and load options</Button>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Root folder">
            <Select value={v.rootFolder ?? ""} disabled={!options} onChange={(e) => set({ rootFolder: e.target.value || null })}>
              <option value="">Only one available</option>
              {!options && v.rootFolder && <option>{v.rootFolder}</option>}
              {options?.folders.map((f) => <option key={f.path} value={f.path}>{f.path}{!f.accessible ? " (not accessible)" : f.freeSpace ? ` (${Math.round(f.freeSpace / 1e9)} GB free)` : ""}</option>)}
            </Select>
          </Field>
          {profile("defaultProfileId", "Default quality profile", "First available")}
        </div>
        <details>
          <summary className="text-sm text-muted hover:text-ink">Quality mapping and monitoring</summary>
          <div className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              {profile("profile2160", "For 4K", "Automatic")}{profile("profile1080", "For 1080p", "Automatic")}{profile("profile720", "For 720p", "Automatic")}
            </div>
            {options && options.languages.length > 0 && (
              <Field label="Language profile"><Select value={v.languageProfileId ?? ""} onChange={(e) => set({ languageProfileId: e.target.value ? Number(e.target.value) : null })}><option value="">Sonarr default</option>{options.languages.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            )}
            {app === "Radarr" && (
              <Field label="Consider a movie available when"><Select value={v.minimumAvailability} onChange={(e) => set({ minimumAvailability: e.target.value })}><option value="announced">Announced</option><option value="inCinemas">In cinemas</option><option value="released">Released digitally or on disc</option></Select></Field>
            )}
            <Check label="Monitor new titles" checked={v.monitored} onChange={(e) => set({ monitored: e.target.checked })} />
            <Check label="Start searching as soon as a title is added" checked={v.searchOnAdd} onChange={(e) => set({ searchOnAdd: e.target.checked })} />
          </div>
        </details>
        <Check label="Enabled" hint="Requests are only sent to enabled instances." checked={v.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        {note}
        <Button type="submit" disabled={busy}>Save</Button>
      </form>
    </Card>
  );
}

export function SyncButton() {
  const { busy, run, note } = useAction();
  return <div className="flex flex-wrap items-center gap-3"><Button variant="secondary" disabled={busy} onClick={() => run(async () => { await api("/admin/sync", "POST"); return "Sync started. Reload in a moment."; })}>Sync libraries now</Button>{note}</div>;
}

export function SettingsForm({ settings, aiConfigured }: { settings: Settings; aiConfigured: boolean }) {
  const [v, setV] = useState(settings);
  const { busy, run, note } = useAction();
  const set = (patch: Partial<Settings>) => setV((x) => ({ ...x, ...patch }));
  return (
    <form className="max-w-2xl space-y-6" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api("/admin/settings", "PUT", v); }); }}>
      <Card className="space-y-4">
        <h2 className="font-semibold">Approval</h2>
        <Check label="Requests need approval" hint="Nothing is sent to Radarr or Sonarr until an administrator approves it." checked={v.approvalEnabled} onChange={(e) => set({ approvalEnabled: e.target.checked })} />
        <Check label="Approve administrators' own requests automatically" checked={v.adminAutoApprove} disabled={!v.approvalEnabled} onChange={(e) => set({ adminAutoApprove: e.target.checked })} />
        <p className="text-xs text-muted">Titles classified as “possibly anime” always wait for a decision, whatever you choose here.</p>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Quality</h2>
        <Field label="Preference">
          <Select value={v.mode} onChange={(e) => set({ mode: e.target.value as Settings["mode"] })}>
            <option value="balanced">Balanced: 4K when it clearly helps</option><option value="storage">Save storage: 4K only with strong evidence</option><option value="quality">Highest quality: 4K whenever it plausibly helps</option>
          </Select>
        </Field>
        <Check label="Allow 4K" checked={v.allow4k} onChange={(e) => set({ allow4k: e.target.checked })} />
        <Field label="Maximum resolution"><Select value={v.maxResolution} onChange={(e) => set({ maxResolution: Number(e.target.value) as Settings["maxResolution"] })}><option value={2160}>2160p (4K)</option><option value={1080}>1080p</option><option value={720}>720p</option></Select></Field>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">HDR formats your screens and players support</legend>
          {(["Dolby Vision", "HDR10+", "HDR10"] as const).map((f) => <Check key={f} label={f} checked={v.hdrFormats.includes(f)} onChange={(e) => set({ hdrFormats: e.target.checked ? [...v.hdrFormats, f] : v.hdrFormats.filter((x) => x !== f) })} />)}
        </fieldset>
        <Check label="Add an AI opinion" disabled={!aiConfigured} checked={v.aiAdvisor && aiConfigured} onChange={(e) => set({ aiAdvisor: e.target.checked })}
          hint={aiConfigured ? "Sends public title information to the Claude API. Shown as an estimate, never as fact." : "Add an Anthropic key under API keys to use this. Recommendations work without it."} />
      </Card>
      {note}
      <Button type="submit" disabled={busy}>Save settings</Button>
    </form>
  );
}

type Channel = Awaited<ReturnType<typeof listChannels>>[number];
const CHANNEL_FIELDS: Record<string, [string, string, string][]> = {
  telegram: [["botToken", "Bot token", "Create a bot with @BotFather"], ["chatId", "Chat ID", "Send your bot a message first, or it cannot reach you"]],
  discord: [["webhookUrl", "Webhook URL", "Channel settings, Integrations, Webhooks"]],
  email: [["host", "SMTP server", ""], ["port", "Port", "465 for TLS, 587 for STARTTLS"], ["username", "Username", ""], ["password", "Password", ""], ["from", "From", ""], ["to", "To", ""]],
};

export function ChannelForm({ c }: { c: Channel }) {
  const [enabled, setEnabled] = useState(c.enabled);
  const [events, setEvents] = useState<string[]>(c.events);
  const [config, setConfig] = useState<Record<string, string>>(Object.fromEntries(Object.entries(c.config).map(([k, v]) => [k, String(v)])));
  const { busy, run, note } = useAction();
  const secret = (k: string) => k === "botToken" || k === "webhookUrl" || k === "password";
  const save = () => api(`/admin/channels/${c.id}`, "PUT", { enabled, events, config });
  return (
    <Card>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { await save(); }); }}>
        <div className="flex items-center justify-between"><h2 className="font-semibold">{c.label}</h2>{c.lastError ? <Badge tone="bad">Last delivery failed</Badge> : c.enabled ? <Badge tone="ok">On</Badge> : <Badge>Off</Badge>}</div>
        {c.lastError && <Notice tone="bad">{c.lastError}</Notice>}
        {CHANNEL_FIELDS[c.id]!.map(([k, label, hint]) => (
          <Field key={k} label={label} hint={hint || undefined}>
            <Input type={secret(k) ? "password" : "text"} autoComplete="off" value={config[k] ?? ""} placeholder={c.savedSecrets.includes(k) ? "Saved. Leave blank to keep it" : ""} onChange={(e) => setConfig({ ...config, [k]: e.target.value })} />
          </Field>
        ))}
        <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">Send when</legend>
          {Object.entries(EVENTS).map(([id, e]) => <Check key={id} label={e.label} checked={events.includes(id)} onChange={(x) => setEvents(x.target.checked ? [...events, id] : events.filter((y) => y !== id))} />)}
        </fieldset>
        <Check label="Enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        {note}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>Save</Button>
          <Button variant="secondary" disabled={busy} onClick={() => run(async () => { await save(); await api(`/admin/channels/${c.id}/test`, "POST"); return "Saved, and a test message was sent."; })}>Save and send a test</Button>
        </div>
      </form>
    </Card>
  );
}

export function NewUserForm() {
  const { busy, run, note } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    void run(async () => { await api("/admin/users", "POST", Object.fromEntries(f)); form.reset(); return "User created"; });
  };
  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-semibold">Add a user</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Username"><Input name="username" required autoComplete="off" /></Field>
          <Field label="Password" hint="At least 10 characters"><Input name="password" type="password" required minLength={10} autoComplete="new-password" /></Field>
          <Field label="Role"><Select name="role" defaultValue="USER"><option value="USER">User</option><option value="ADMIN">Administrator</option></Select></Field>
        </div>
        {note}
        <Button type="submit" disabled={busy}>Add user</Button>
      </form>
    </Card>
  );
}

export function UserActions({ id, username, role, disabled, self }: { id: string; username: string; role: string; disabled: boolean; self: boolean }) {
  const { busy, run, note } = useAction();
  const patch = (body: object, done: string) => run(async () => { await api(`/admin/users/${id}`, "PATCH", body); return done; });
  if (self) return <span className="text-xs text-muted">This is you</span>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ role: role === "ADMIN" ? "USER" : "ADMIN" }, "Role changed")}>{role === "ADMIN" ? "Make user" : "Make administrator"}</Button>
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => { const p = window.prompt(`New password for ${username} (at least 10 characters)`); if (p) void patch({ password: p }, "Password changed"); }}>Set password</Button>
      <Button size="sm" variant={disabled ? "secondary" : "danger"} disabled={busy} onClick={() => patch({ disabled: !disabled }, disabled ? "Enabled" : "Disabled")}>{disabled ? "Enable" : "Disable"}</Button>
      {note}
    </div>
  );
}

export function PasswordForm() {
  const { busy, run, note } = useAction();
  return (
    <Card className="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); void run(async () => { await api("/auth/password", "POST", { current: f.get("current"), next: f.get("next") }); form.reset(); return "Password changed. Other devices were signed out."; }); }}>
        <h2 className="font-semibold">Change your password</h2>
        <Field label="Current password"><Input name="current" type="password" required autoComplete="current-password" /></Field>
        <Field label="New password" hint="At least 10 characters"><Input name="next" type="password" required minLength={10} autoComplete="new-password" /></Field>
        {note}
        <Button type="submit" disabled={busy}>Change password</Button>
      </form>
    </Card>
  );
}
