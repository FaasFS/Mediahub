import { decrypt, encrypt } from "../crypto";
import { db } from "../db";
import { env } from "../env";
import { AppError, messageOf } from "../errors";
import { enqueueNotification } from "../queue";
import { PROVIDERS, type Message } from "./providers";
import { EVENTS, type EventId } from "@/lib/events";

const context = (id: string) => `channel:${id}`;

/** Stores in-app notifications and queues external ones. Never throws: a notification must not break a request. */
export async function notify(event: EventId, m: { title: string; body: string; path: string; requesterId?: string | null }) {
  try {
    const admins = await db.user.findMany({ where: { role: "ADMIN", disabled: false }, select: { id: true } });
    const ids = new Set(admins.map((a) => a.id));
    if (m.requesterId && EVENTS[event].requester) ids.add(m.requesterId);
    await db.notification.createMany({ data: [...ids].map((userId) => ({ userId, event, title: m.title, body: m.body, link: m.path })) });

    const channels = await db.notificationChannel.findMany({ where: { enabled: true, events: { hasSome: event === "approval" ? ["approval", "submitted"] : [event] } } });
    const link = new URL(m.path, env().APP_URL).toString();
    await Promise.all(channels.map((c) => enqueueNotification({ channel: c.id, title: m.title, body: m.body, link })));
  } catch (e) {
    console.error("[notify]", event, messageOf(e));
  }
}

export async function deliver(channelId: string, message: Message) {
  const row = await db.notificationChannel.findUnique({ where: { id: channelId } });
  const provider = PROVIDERS[channelId];
  if (!row?.configEnc || !provider) throw new AppError(409, "not_configured", "This channel is not configured yet.");
  try {
    await provider.send(provider.schema.parse(JSON.parse(decrypt(row.configEnc, context(channelId)))), message);
    await db.notificationChannel.update({ where: { id: channelId }, data: { lastOkAt: new Date(), lastError: null, lastErrorAt: null } });
  } catch (e) {
    await db.notificationChannel.update({ where: { id: channelId }, data: { lastError: messageOf(e).slice(0, 300), lastErrorAt: new Date() } });
    throw e instanceof AppError ? e : new AppError(502, "delivery_failed", messageOf(e));
  }
}

/** Channel settings for the admin page; secrets are replaced by a flag. */
export async function listChannels() {
  const rows = await db.notificationChannel.findMany();
  return Object.values(PROVIDERS).map((p) => {
    const row = rows.find((r) => r.id === p.id);
    const config: Record<string, unknown> = row?.configEnc ? JSON.parse(decrypt(row.configEnc, context(p.id))) : {};
    const saved = p.secrets.filter((s) => config[s]);
    for (const s of p.secrets) delete config[s];
    return { id: p.id, label: p.label, enabled: row?.enabled ?? false, events: row?.events ?? Object.keys(EVENTS), config, savedSecrets: saved, lastOkAt: row?.lastOkAt ?? null, lastError: row?.lastError ?? null };
  });
}

export async function saveChannel(id: string, input: { enabled: boolean; events: string[]; config: Record<string, unknown> }) {
  const p = PROVIDERS[id];
  if (!p) throw new AppError(404, "not_found", "Unknown channel.");
  const row = await db.notificationChannel.findUnique({ where: { id } });
  const old: Record<string, unknown> = row?.configEnc ? JSON.parse(decrypt(row.configEnc, context(id))) : {};
  const merged = { ...input.config };
  // A blank secret means "keep the saved one".
  for (const s of p.secrets) if (!merged[s]) merged[s] = old[s];
  const parsed = p.schema.safeParse(merged);
  if (!parsed.success) {
    if (!input.enabled && !row?.configEnc) return; // nothing configured and staying off
    const i = parsed.error.issues[0]!;
    throw new AppError(400, "invalid_input", `${i.path.join(".")}: ${i.message}`);
  }
  const data = { enabled: input.enabled, events: input.events.filter((e) => e in EVENTS), configEnc: encrypt(JSON.stringify(parsed.data), context(id)) };
  await db.notificationChannel.upsert({ where: { id }, create: { id, ...data }, update: data });
}
