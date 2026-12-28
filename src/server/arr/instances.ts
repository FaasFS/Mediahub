import type { Instance } from "@/generated/prisma/client";
import { decrypt } from "../crypto";
import { db } from "../db";
import { AppError, messageOf, UpstreamError } from "../errors";
import { SLOT_IDS, SLOTS, type SlotId } from "../routing/route";
import { RadarrService, SonarrService } from "./client";

export const keyContext = (id: string) => `instance:${id}`;

/** Creates the four fixed slots on first use. */
export async function ensureSlots() {
  await db.instance.createMany({
    data: SLOT_IDS.map((id) => ({ id, name: `${SLOTS[id].label} (${SLOTS[id].app})` })),
    skipDuplicates: true,
  });
}

export async function listInstances(): Promise<Instance[]> {
  await ensureSlots();
  const rows = await db.instance.findMany();
  return SLOT_IDS.map((id) => rows.find((r) => r.id === id)!);
}

export function connect(i: Instance): RadarrService | SonarrService {
  if (!i.url || !i.apiKeyEnc) throw new AppError(409, "not_configured", `${i.name} is not configured yet.`);
  const conn = { name: i.name, url: i.url, apiKey: decrypt(i.apiKeyEnc, keyContext(i.id)) };
  return SLOTS[i.id as SlotId].app === "Radarr" ? new RadarrService(conn) : new SonarrService(conn);
}

/** Runs an operation and records whether the instance is reachable, so the dashboard reflects reality. */
export async function withHealth<T>(i: Instance, run: () => Promise<T>): Promise<T> {
  try {
    const result = await run();
    await db.instance.update({ where: { id: i.id }, data: { lastOkAt: new Date(), lastError: null, lastErrorAt: null } });
    return result;
  } catch (e) {
    // A refused operation or a missing title says nothing about the connection.
    if (e instanceof UpstreamError && e.kind !== "rejected" && e.kind !== "not_found")
      await db.instance.update({ where: { id: i.id }, data: { lastError: messageOf(e), lastErrorAt: new Date() } });
    throw e;
  }
}

/** What the browser may see. The API key never leaves the server. */
export function publicInstance(i: Instance) {
  const { apiKeyEnc, queue: _queue, ...rest } = i;
  return { ...rest, hasApiKey: Boolean(apiKeyEnc), slot: SLOTS[i.id as SlotId] };
}
export type PublicInstance = ReturnType<typeof publicInstance>;
