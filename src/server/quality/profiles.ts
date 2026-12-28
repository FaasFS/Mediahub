import type { QualityProfile } from "../arr/types";

export interface ProfileRange {
  id: number;
  name: string;
  max: number;
  min: number;
  cutoff: number;
}

/** Reads which resolutions a Radarr/Sonarr quality profile really allows. */
export function profileRange(p: QualityProfile): ProfileRange {
  const allowed: number[] = [];
  let cutoff = 0;
  for (const item of p.items) {
    // An item is either a single quality or a named group of qualities.
    const qualities = item.quality ? [item.quality] : (item.items ?? []).flatMap((x) => (x.quality ? [x.quality] : []));
    const res = qualities.map((q) => q.resolution);
    if ((item.quality?.id ?? item.id) === p.cutoff) cutoff = Math.max(0, ...res);
    if (item.allowed) allowed.push(...res);
  }
  const real = allowed.filter((r) => r > 0);
  return { id: p.id, name: p.name, max: Math.max(0, ...real), min: real.length ? Math.min(...real) : 0, cutoff };
}

export interface ProfileChoice {
  id: number;
  name: string;
  reason: string;
}

/**
 * Picks one of the destination's own profiles. Order: administrator mapping, a profile that tops out exactly
 * at the target, the best profile below it, the instance default, and only then anything else.
 */
export function selectProfile(
  profiles: QualityProfile[],
  target: number,
  config: { profile2160: number | null; profile1080: number | null; profile720: number | null; defaultProfileId: number | null },
): ProfileChoice | null {
  const byId = (id: number | null) => (id === null ? undefined : profiles.find((p) => p.id === id));
  const mapped = byId(target === 2160 ? config.profile2160 : target === 1080 ? config.profile1080 : config.profile720);
  if (mapped) return { id: mapped.id, name: mapped.name, reason: `Configured for ${target}p on this instance` };

  const ranges = profiles.map(profileRange).filter((r) => r.max > 0);
  const rank = (a: ProfileRange, b: ProfileRange) =>
    b.max - a.max || Number(b.cutoff === b.max) - Number(a.cutoff === a.max) || b.min - a.min;

  const exact = ranges.filter((r) => r.max === target).sort(rank)[0];
  if (exact) return { id: exact.id, name: exact.name, reason: `Highest quality allowed is ${target}p` };
  const below = ranges.filter((r) => r.max < target).sort(rank)[0];
  if (below) return { id: below.id, name: below.name, reason: `No ${target}p profile exists here; this is the best one below it` };
  const fallback = byId(config.defaultProfileId) ?? profiles[0];
  return fallback ? { id: fallback.id, name: fallback.name, reason: "No profile matches the recommendation; using the default" } : null;
}
