import type { Instance, Prisma, Request } from "@/generated/prisma/client";
import { ACTIVE_STATUSES, type MediaDetails, type StatusName } from "@/lib/types";
import { RadarrService, SonarrService } from "../arr/client";
import { connect, listInstances, withHealth } from "../arr/instances";
import { audit } from "../audit";
import type { SessionUser } from "../auth";
import { db } from "../db";
import { AppError, messageOf, UpstreamError } from "../errors";
import { getDetails, libraryFor } from "../metadata/service";
import { notify } from "../notifications/service";
import { selectProfile } from "../quality/profiles";
import { recommendFor } from "../quality/service";
import { enqueueSubmit } from "../queue";
import { decideRoute, SLOTS, type SlotId } from "../routing/route";
import { getSettings } from "../settings";

export interface CreateInput {
  mediaId: string;
  seasons?: number[];
  /** Administrator-only overrides. */
  forceAnime?: boolean;
  qualityProfileId?: number;
  rootFolder?: string;
}

/** Moves a request between states only if it is still in an expected state, and records the event. */
export async function transition(id: string, from: StatusName[], to: StatusName, message: string, data: Prisma.RequestUncheckedUpdateManyInput = {}): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.request.updateMany({ where: { id, status: { in: from } }, data: { ...data, status: to } });
    if (!count) return false;
    await tx.requestEvent.create({ data: { requestId: id, status: to, message } });
    return true;
  });
}

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === "P2002";

export async function createRequest(user: SessionUser, input: CreateInput): Promise<Request> {
  const admin = user.role === "ADMIN";
  if (!admin && (input.forceAnime !== undefined || input.qualityProfileId !== undefined || input.rootFolder !== undefined))
    throw new AppError(403, "forbidden", "Only administrators can override routing or quality.");

  const { media, row, anime } = await getDetails(input.mediaId);
  if (media.type === "tv" && !media.tvdbId)
    throw new AppError(422, "no_tvdb_id", "This series has no TVDB id, which Sonarr needs. It may be too new; try again later.");
  const seasons = validSeasons(media, input.seasons);

  const existing = (await libraryFor([media])).get(media.id)?.[0];
  if (existing)
    throw new AppError(409, "in_library", `${media.title} is already in ${existing.instanceName}${existing.hasFile ? " and available" : ", waiting for a download"}.`);

  const route = decideRoute(media.type, anime, input.forceAnime);
  const instance = (await listInstances()).find((i) => i.id === route.slot)!;
  if (!instance.enabled) throw new AppError(409, "instance_disabled", `${instance.name} is the correct destination, but it is not configured or enabled.`);

  const rec = await recommendFor(media, row, route.anime);

  // Resolve against the live instance now if possible. If it is offline, submission resolves it later.
  let choice: { id: number; name: string; reason: string } | null = null;
  try {
    const profiles = await withHealth(instance, () => connect(instance).qualityProfiles());
    if (input.qualityProfileId !== undefined) {
      const p = profiles.find((x) => x.id === input.qualityProfileId);
      if (!p) throw new AppError(400, "bad_profile", `That quality profile does not exist on ${instance.name}.`);
      choice = { id: p.id, name: p.name, reason: "Chosen by an administrator" };
    } else choice = selectProfile(profiles, rec.resolution, instance);
  } catch (e) {
    if (!(e instanceof UpstreamError) || !e.transient) throw e;
  }

  const settings = await getSettings();
  const wait = route.needsReview || (settings.approvalEnabled && !(admin && settings.adminAutoApprove));
  let request: Request;
  try {
    request = await db.request.create({
      data: {
        mediaId: media.id,
        status: wait ? "PENDING" : "APPROVED",
        anime: route.anime,
        routeReason: route.reason,
        routeOverridden: route.overridden,
        needsReview: route.needsReview,
        instanceId: instance.id,
        resolution: rec.resolution,
        qualityReason: choice ? `${rec.headline} ${choice.reason}.` : rec.headline,
        qualityProfileId: input.qualityProfileId ?? null,
        profileName: choice?.name ?? null,
        rootFolder: input.rootFolder ?? null,
        seasons,
        requestedById: user.id,
        ...(!wait && { decidedById: admin ? user.id : null }),
        events: { create: { status: wait ? "PENDING" : "APPROVED", message: wait ? (route.needsReview ? route.reason : "Waiting for approval") : "Approved automatically" } },
      },
    });
  } catch (e) {
    // The partial unique index is what guarantees this under concurrency.
    if (isUniqueViolation(e)) throw new AppError(409, "already_requested", `${media.title} has already been requested.`);
    throw e;
  }

  await audit(user, "request.create", media.id, { title: media.title, instance: instance.id, route: route.reason, overridden: route.overridden, resolution: rec.resolution });
  const body = `${user.username} requested ${describe(media)} in ${rec.resolution}p, for ${instance.name}.`;
  await notify(wait ? "approval" : "submitted", { title: wait ? `Approval needed: ${media.title}` : `New request: ${media.title}`, body, path: `/requests#${request.id}` });
  if (!wait) await enqueueSubmit(request.id);
  return request;
}

const describe = (m: { title: string; year: number | null }) => `${m.title}${m.year ? ` (${m.year})` : ""}`;

function validSeasons(media: MediaDetails, wanted: number[] | undefined): number[] {
  if (media.type === "movie" || !wanted?.length) return [];
  const known = media.seasons.map((s) => s.number);
  const unknown = wanted.filter((n) => !known.includes(n));
  if (unknown.length) throw new AppError(400, "bad_season", `Unknown season: ${unknown.join(", ")}.`);
  const unique = [...new Set(wanted)].sort((a, b) => a - b);
  const regular = known.filter((n) => n > 0);
  return regular.length === unique.length && regular.every((n) => unique.includes(n)) ? [] : unique;
}

async function load(id: string) {
  const r = await db.request.findUnique({ where: { id }, include: { media: true, instance: true } });
  if (!r) throw new AppError(404, "not_found", "Request not found.");
  return r;
}

export async function approveRequest(user: SessionUser, id: string, o: { forceAnime?: boolean; qualityProfileId?: number }) {
  const r = await load(id);
  if (r.needsReview && o.forceAnime === undefined) throw new AppError(400, "route_required", "Choose whether this is anime or regular before approving.");
  const data: Prisma.RequestUncheckedUpdateManyInput = { decidedById: user.id, needsReview: false };
  let message = `Approved by ${user.username}`;

  if (o.forceAnime !== undefined && (o.forceAnime !== r.anime || r.needsReview)) {
    const { media, anime } = await getDetails(r.mediaId);
    const route = decideRoute(media.type, anime, o.forceAnime);
    const instance = (await listInstances()).find((i) => i.id === route.slot)!;
    if (!instance.enabled) throw new AppError(409, "instance_disabled", `${instance.name} is not configured or enabled.`);
    // Profile and folder ids belong to one instance, so they never carry over to another.
    Object.assign(data, { anime: route.anime, instanceId: instance.id, routeReason: route.reason, routeOverridden: route.overridden });
    if (instance.id !== r.instanceId) Object.assign(data, { qualityProfileId: null, profileName: null, rootFolder: null });
    message += `, routed to ${instance.name}`;
  }
  if (o.qualityProfileId !== undefined) data.qualityProfileId = o.qualityProfileId;
  if (!(await transition(id, ["PENDING"], "APPROVED", message, data))) throw new AppError(409, "not_pending", "This request is no longer waiting for approval.");
  await audit(user, "request.approve", r.mediaId, { requestId: id, title: r.media.title, ...o });
  await enqueueSubmit(id);
}

export async function declineRequest(user: SessionUser, id: string, reason: string) {
  const r = await load(id);
  if (!(await transition(id, ["PENDING"], "DECLINED", reason || `Declined by ${user.username}`, { decidedById: user.id })))
    throw new AppError(409, "not_pending", "This request is no longer waiting for approval.");
  await audit(user, "request.decline", r.mediaId, { requestId: id, title: r.media.title, reason });
  await notify("declined", { title: `Declined: ${r.media.title}`, body: reason || "The request was declined.", path: `/requests#${id}`, requesterId: r.requestedById });
}

/** Users may withdraw their own request until it is sent. Afterwards only an administrator can, which also removes it from Radarr/Sonarr. */
export async function cancelRequest(user: SessionUser, id: string) {
  const r = await load(id);
  const admin = user.role === "ADMIN";
  if (!admin && r.requestedById !== user.id) throw new AppError(404, "not_found", "Request not found.");
  if (["AVAILABLE", "CANCELLED", "DECLINED"].includes(r.status)) throw new AppError(409, "finished", "This request is already finished.");

  if (r.arrId === null) {
    if (!(await transition(id, ["PENDING", "APPROVED", "FAILED"], "CANCELLED", `Cancelled by ${user.username}`)))
      throw new AppError(409, "changed", "The request just changed state. Reload and try again.");
  } else {
    if (!admin) throw new AppError(403, "forbidden", "This request was already sent. Ask an administrator to cancel it.");
    await withHealth(r.instance, () => removeFromArr(r.instance, r.arrId!));
    await transition(id, ["SENT", "MONITORED", "SEARCHING", "DOWNLOADING", "FAILED"], "CANCELLED", `Cancelled by ${user.username} and removed from ${r.instance.name}`);
    await db.libraryItem.deleteMany({ where: { instanceId: r.instanceId, arrId: r.arrId } });
  }
  await audit(user, "request.cancel", r.mediaId, { requestId: id, title: r.media.title });
}

/** Removes an entry that has no files. Files are never deleted by this application. */
async function removeFromArr(instance: Instance, arrId: number) {
  const c = connect(instance);
  try {
    const hasFiles = c instanceof RadarrService ? (await c.movie(arrId)).hasFile : ((await c.series(arrId)).statistics?.episodeFileCount ?? 0) > 0;
    if (hasFiles) throw new AppError(409, "has_files", `Files were already downloaded. Manage this title in ${instance.name} instead.`);
    await c.remove(arrId);
  } catch (e) {
    if (e instanceof UpstreamError && e.kind === "not_found") return; // already gone
    throw e;
  }
}

export async function retryRequest(user: SessionUser, id: string) {
  const r = await load(id);
  if (r.status !== "FAILED") throw new AppError(409, "not_failed", "Only failed requests can be retried.");
  try {
    if (r.arrId === null) {
      await transition(id, ["FAILED"], "APPROVED", `Retried by ${user.username}`, { error: null });
      await enqueueSubmit(id);
    } else {
      await withHealth(r.instance, () => connect(r.instance).search(r.arrId!));
      await transition(id, ["FAILED"], "SEARCHING", `New search started by ${user.username}`, { error: null });
    }
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError(409, "already_requested", "Another active request exists for this title.");
    throw e;
  }
  await audit(user, "request.retry", r.mediaId, { requestId: id, title: r.media.title });
}

/** Looks in both instances of the same type. Uses the last sync only for a non-destination instance that is offline. */
async function findExisting(r: { instanceId: string }, media: MediaDetails): Promise<{ instance: Instance; arrId: number } | null> {
  for (const i of await listInstances()) {
    if (SLOTS[i.id as SlotId].kind !== media.type || !i.enabled) continue;
    try {
      const c = connect(i);
      const found = c instanceof RadarrService ? await c.findByTmdb(media.tmdbId) : await (c as SonarrService).findByTvdb(media.tvdbId!);
      if (found) return { instance: i, arrId: found.id };
    } catch (e) {
      if (i.id === r.instanceId) throw e;
      if (!i.lastSyncAt) throw new UpstreamError(i.name, "network", "is unreachable and was never synced, so duplicates cannot be ruled out.");
      const item = await db.libraryItem.findFirst({ where: { instanceId: i.id, ...(media.type === "movie" ? { tmdbId: media.tmdbId } : { tvdbId: media.tvdbId }) } });
      if (item) return { instance: i, arrId: item.arrId };
    }
  }
  return null;
}

/** Worker entry point. Safe to repeat: it re-checks for duplicates each time and adopts an entry it finds at the destination. */
export async function submitRequest(id: string) {
  const r = await load(id);
  if (r.status !== "APPROVED") return;
  if (!r.instance.enabled) throw new AppError(409, "instance_disabled", `${r.instance.name} is disabled.`);
  const { media } = await getDetails(r.mediaId);

  const existing = await findExisting(r, media);
  if (existing && existing.instance.id !== r.instanceId)
    throw new AppError(409, "in_library", `Already present in ${existing.instance.name}, so it was not added to ${r.instance.name}.`);

  let arrId = existing?.arrId;
  let profileName = r.profileName;
  let rootFolder = r.rootFolder;
  if (arrId === undefined) {
    const c = connect(r.instance);
    const [profiles, folders] = await withHealth(r.instance, () => Promise.all([c.qualityProfiles(), c.rootFolders()]));
    const chosen = r.qualityProfileId !== null ? profiles.find((p) => p.id === r.qualityProfileId) : selectProfile(profiles, r.resolution, r.instance);
    if (!chosen) throw new AppError(422, "no_profile", r.qualityProfileId !== null ? `The chosen quality profile no longer exists on ${r.instance.name}.` : `${r.instance.name} has no quality profiles.`);
    const wantedFolder = r.rootFolder ?? r.instance.rootFolder;
    const folder = wantedFolder ? folders.find((f) => f.path === wantedFolder) : folders.length === 1 ? folders[0] : undefined;
    if (!folder)
      throw new AppError(422, "no_root_folder", wantedFolder ? `Root folder ${wantedFolder} does not exist on ${r.instance.name}.` : folders.length ? `Choose a default root folder for ${r.instance.name}.` : `${r.instance.name} has no root folder.`);
    if (!folder.accessible) throw new AppError(422, "root_folder_offline", `Root folder ${folder.path} is not accessible to ${r.instance.name}.`);
    profileName = chosen.name;
    rootFolder = folder.path;
    const common = { qualityProfileId: chosen.id, rootFolder: folder.path, monitored: r.instance.monitored, search: r.instance.searchOnAdd };
    const added =
      c instanceof RadarrService
        ? await c.add({ ...common, tmdbId: media.tmdbId, minimumAvailability: r.instance.minimumAvailability })
        : await c.add({ ...common, tvdbId: media.tvdbId!, languageProfileId: r.instance.languageProfileId, anime: r.anime, seasons: r.seasons });
    arrId = added.id;
  }

  const message = existing ? `Already in ${r.instance.name}; linked to the existing entry` : `Added to ${r.instance.name} with profile “${profileName}”`;
  if (!(await transition(id, ["APPROVED"], "SENT", message, { arrId, profileName, rootFolder, error: null }))) {
    // Cancelled while we were talking to the instance: undo only what we just created.
    if (!existing) await removeFromArr(r.instance, arrId);
    return;
  }
  await notify("sent", { title: `Sent: ${media.title}`, body: `${message}.`, path: `/requests#${id}`, requesterId: r.requestedById });
}

export async function failRequest(id: string, error: unknown) {
  const r = await load(id);
  const message = messageOf(error);
  if (!(await transition(id, ["APPROVED"], "FAILED", message, { error: message }))) return;
  await notify("failed", { title: `Request failed: ${r.media.title}`, body: message, path: `/requests#${id}`, requesterId: r.requestedById });
}

export const noteAttempt = (id: string, error: unknown) =>
  db.request.updateMany({ where: { id, status: "APPROVED" }, data: { error: `Retrying. ${messageOf(error)}`, attempts: { increment: 1 } } });

export async function listRequests(user: SessionUser, filter: { status?: StatusName[]; take?: number } = {}) {
  return db.request.findMany({
    where: { ...(user.role !== "ADMIN" && { requestedById: user.id }), ...(filter.status && { status: { in: filter.status } }) },
    include: {
      media: { select: { id: true, title: true, year: true, type: true, tmdbId: true, summary: true, animeLevel: true, animeScore: true } },
      instance: { select: { name: true } },
      requestedBy: { select: { username: true } },
      events: { orderBy: { createdAt: "asc" } },
    },
    orderBy: { createdAt: "desc" },
    take: filter.take ?? 100,
  });
}
export type RequestRow = Awaited<ReturnType<typeof listRequests>>[number];
export { ACTIVE_STATUSES };
