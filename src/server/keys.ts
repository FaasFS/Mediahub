import { KEY_NAMES, KEY_SERVICES, type KeyName, type KeyStates } from "@/lib/api-keys";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { env } from "./env";
import { messageOf } from "./errors";

/**
 * API keys for metadata services. A key saved in the web interface wins over the same variable in the
 * environment, and removing one there switches it off even if the environment still has it.
 */
export type Keys = Partial<Record<KeyName, string>>;
type Stored = { enc: string } | { removed: true };

const row = (name: KeyName) => `key:${name}`;
const secrets = new Set(KEY_SERVICES.flatMap((s) => s.fields.filter((f) => f.secret).map((f) => f.name)));

function fromEnv(name: KeyName): string | undefined {
  const v = env()[name];
  return typeof v === "boolean" ? (v ? "true" : undefined) : v;
}

async function load() {
  const rows = await db.setting.findMany({ where: { key: { in: KEY_NAMES.map(row) } } });
  const stored = new Map(rows.map((r) => [r.key, r.value as unknown as Stored]));
  const keys: Keys = {};
  const states = {} as KeyStates;
  for (const name of KEY_NAMES) {
    const s = stored.get(row(name));
    const file = fromEnv(name);
    let value = s ? undefined : file;
    let unreadable = false;
    if (s && "enc" in s)
      try {
        value = decrypt(s.enc, row(name));
      } catch (e) {
        unreadable = true;
        console.warn(`[keys] ${name}: ${messageOf(e)}`);
      }
    if (value) keys[name] = value;
    states[name] = {
      source: s ? ("enc" in s ? "saved" : "removed") : file ? "file" : "none",
      preview: !value ? null : !secrets.has(name) ? value : value.length >= 16 ? value.slice(-4) : null,
      inFile: Boolean(file), unreadable,
    };
  }
  return { keys, states };
}

const cache = globalThis as unknown as { __umhKeys?: { until: number; value: Promise<Keys> } };

/** Kept for a moment only, so the worker and the web server both notice a change without a restart. */
export function getKeys(): Promise<Keys> {
  if (!cache.__umhKeys || cache.__umhKeys.until < Date.now()) {
    const value = load().then((r) => r.keys);
    value.catch(() => (cache.__umhKeys = undefined));
    cache.__umhKeys = { until: Date.now() + 3000, value };
  }
  return cache.__umhKeys.value;
}

export const getKeyStates = async (): Promise<KeyStates> => (await load()).states;

export interface KeyChanges { set: Keys; remove: KeyName[]; reset: KeyName[] }

export async function saveKeys({ set, remove, reset }: KeyChanges) {
  const write = (name: KeyName, value: Stored) => db.setting.upsert({ where: { key: row(name) }, create: { key: row(name), value }, update: { value } });
  const clear = [...reset, ...remove.filter((n) => !fromEnv(n))];
  await db.$transaction([
    ...Object.entries(set).map(([n, v]) => write(n as KeyName, { enc: encrypt(v, row(n as KeyName)) })),
    ...remove.filter((n) => fromEnv(n)).map((n) => write(n, { removed: true })),
    ...(clear.length ? [db.setting.deleteMany({ where: { key: { in: clear.map(row) } } })] : []),
  ]);
  cache.__umhKeys = undefined;
}
