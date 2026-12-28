import { resolutionLabel, type MediaDetails, type QualityFact, type QualityRecommendation, type Resolution } from "@/lib/types";
import type { Settings } from "../settings";

/** Facts an administrator entered with a citation. */
export interface SourceSpecInput {
  native4k: boolean | null;
  masterNote: string | null;
  hdrFormats: string[];
  sourceUrl: string | null;
}

/** An opinion from the optional AI advisor. Never treated as fact. */
export interface AiEstimate {
  likelyNative4k: "likely" | "unlikely" | "unknown";
  worth4k: "yes" | "no" | "unsure";
  rationale: string;
  model: string;
}

export interface QualityInput {
  media: Pick<MediaDetails, "type" | "year" | "genres" | "networks" | "votes" | "runtime" | "releases" | "seasons">;
  isAnime: boolean;
  spec?: SourceSpecInput | null;
  ai?: AiEstimate | null;
  libraryFile?: { resolution: number | null; hdr: string | null; instance: string } | null;
  settings: Pick<Settings, "maxResolution" | "allow4k" | "hdrFormats" | "mode">;
}

const THRESHOLD = { quality: 45, balanced: 60, storage: 75 };
const UHD_NOTE = /\b(4k|uhd|ultra[\s-]?hd)\b/i;
const UHD_NETWORKS = ["Netflix", "Apple TV", "Apple TV+", "Prime Video", "Amazon", "Disney+"];

/** Finds HDR formats named in free text such as a disc release note. */
export function hdrInText(text: string): string[] {
  const out: string[] = [];
  if (/dolby\s*vision|\bDV\b/i.test(text)) out.push("Dolby Vision");
  if (/hdr10\+|hdr10\s?plus/i.test(text)) out.push("HDR10+");
  if (/\bhdr(10)?\b(?!\+)/i.test(text)) out.push("HDR10");
  return out;
}

/**
 * Scores how worthwhile 4K is and compares it with a threshold set by the storage mode.
 * Every fact carries its provenance; anything derived from era, genre or network is an estimate.
 */
export function recommendQuality(i: QualityInput): QualityRecommendation {
  const { media: m, settings: s, spec } = i;
  const facts: QualityFact[] = [];
  const reasons: string[] = [];
  const animated = m.genres.includes("Animation");
  const movie = m.type === "movie";
  const year = m.year;

  const uhd = m.releases.find((r) => UHD_NOTE.test(r.note));
  const hdr = new Set<string>(spec?.hdrFormats ?? []);
  for (const r of m.releases) for (const f of hdrInText(r.note)) hdr.add(f);

  let score = 50;
  let native: boolean | null = spec?.native4k ?? null;
  let upscale: "unlikely" | "possible" | "likely" | "unknown" = "unknown";

  // --- 1. Verified information ---
  if (spec && spec.native4k !== null) {
    const source = spec.sourceUrl ? `Administrator, citing ${spec.sourceUrl}` : "Administrator";
    facts.push({ label: "Native 4K master", value: spec.native4k ? "Yes" : "No, 4K versions are upscaled", status: "verified", source });
    if (spec.masterNote) facts.push({ label: "Master", value: spec.masterNote, status: "verified", source });
    score = spec.native4k ? 88 : 22;
    upscale = spec.native4k ? "unlikely" : "likely";
    reasons.push(spec.native4k ? "A genuine 4K master is confirmed." : "4K versions of this title are confirmed upscales, so good 1080p holds nearly all the real detail.");
  }
  if (uhd) {
    facts.push({
      label: "4K release",
      value: `${uhd.kind === "physical" ? "Physical" : "Digital"} 4K release listed (${uhd.country}, ${uhd.date || "no date"})`,
      status: "verified",
      source: "TMDB release notes",
    });
  } else {
    facts.push({ label: "4K release", value: "None listed. Notes are often incomplete, so this does not rule one out", status: "unknown", source: "TMDB release notes" });
  }

  // --- 2. Estimates, used only where the master is not confirmed ---
  if (native === null) {
    const estimate = (points: number, why: string) => {
      score += points;
      reasons.push(why);
    };
    if (animated && i.isAnime) {
      if (!movie) {
        estimate(-40, "TV anime is usually produced at or below 1080p, so 4K versions are typically upscales.");
        upscale = "likely";
      } else if (year !== null && year < 2000 && uhd) {
        estimate(28, "A film-era anime with a 4K release listed: cel animation on film can benefit from a 4K scan.");
        upscale = "possible";
      } else {
        estimate(uhd ? 0 : -25, uhd
          ? "A 4K release is listed, but modern anime films are often produced near 2K, so the gain is mostly HDR and less compression."
          : "Anime films are often produced near 2K and no 4K release is listed.");
        upscale = uhd ? "possible" : "likely";
      }
    } else if (animated && !movie) {
      estimate(-30, "Animated series are usually produced in HD or lower, so 4K rarely adds real detail.");
      upscale = "likely";
    } else if (animated) {
      estimate(uhd ? 14 : -15, uhd
        ? "A 4K release is listed. Animated films are often finished near 2K, so the gain may be mostly HDR and less compression."
        : "Animated films are often finished near 2K, and no 4K release is listed.");
      upscale = "possible";
    } else if (movie) {
      if (uhd) estimate(26, "A 4K release is listed for this live-action film.");
      if (year === null) estimate(-10, "The release year is unknown, so the source cannot be estimated.");
      else if (year >= 2016) {
        estimate(10, "Recent films are frequently finished in 4K.");
        upscale = uhd ? "unlikely" : "possible";
      } else if (year >= 2002) {
        estimate(-8, "Films from this era were often finished on a 2K digital intermediate, so a 4K version may be an upscale.");
        upscale = "possible";
      } else {
        estimate(uhd ? 8 : -12, uhd
          ? "Shot in the film era, where a new 4K scan can reveal real detail."
          : "Shot in the film era, but no 4K restoration is listed.");
        upscale = uhd ? "unlikely" : "unknown";
      }
      if (m.genres.some((g) => ["Science Fiction", "Action", "Adventure", "War", "Fantasy"].includes(g)))
        estimate(6, "Large-scale visuals make extra resolution and HDR easier to notice.");
      else if (m.genres.some((g) => ["Comedy", "Romance", "TV Movie"].includes(g)))
        estimate(-8, "A dialogue-driven film gains comparatively little from 4K.");
      if (m.votes < 100) estimate(-12, "A lesser-known release, so a good 4K version is less likely to exist.");
    } else {
      const streamer = m.networks.find((n) => UHD_NETWORKS.includes(n));
      if (streamer && year !== null && year >= 2017) {
        estimate(16, `${streamer} commonly commissions its recent live-action originals in 4K.`);
        upscale = "unlikely";
      } else if (year !== null && year < 2012) {
        estimate(-32, "Television of this era was rarely mastered above 1080p.");
        upscale = "likely";
      } else {
        estimate(-18, "Most broadcast series are produced and delivered in HD.");
        upscale = "possible";
      }
      const episodes = m.seasons.filter((x) => x.number > 0).reduce((n, x) => n + x.episodes, 0);
      if (episodes > 60) estimate(-8, `With ${episodes} episodes, the storage cost of 4K adds up quickly.`);
    }
    facts.push({ label: "Native 4K master", value: "Not confirmed by any available source", status: "unknown", source: "None" });
  }
  facts.push({
    label: "Risk of an upscale",
    value: { unlikely: "Low", possible: "Moderate", likely: "High", unknown: "Unknown" }[upscale],
    status: spec?.native4k != null ? "verified" : upscale === "unknown" ? "unknown" : "estimated",
    source: spec?.native4k != null ? "Administrator" : "Production era, format and network",
  });

  // --- 3. HDR ---
  const usable = [...hdr].filter((f) => (s.hdrFormats as string[]).includes(f));
  if (hdr.size) {
    facts.push({ label: "HDR", value: [...hdr].join(", "), status: "verified", source: spec?.hdrFormats.length ? "Administrator" : "TMDB release notes" });
    if (usable.length) {
      score += native === false ? 18 : 10;
      reasons.push(`${usable[0]} is available and supported by your setup, which is often more visible than resolution alone.`);
    } else reasons.push("HDR exists for this title, but not in a format your setup is configured for.");
  } else facts.push({ label: "HDR", value: "No information available", status: "unknown", source: "None" });

  if (i.libraryFile?.resolution)
    facts.push({
      label: "File you already have",
      value: `${i.libraryFile.resolution}p${i.libraryFile.hdr ? `, ${i.libraryFile.hdr}` : ""}`,
      status: "verified",
      source: i.libraryFile.instance,
    });

  // --- 4. AI opinion: a small nudge, and only when nothing is confirmed ---
  if (i.ai) {
    facts.push({ label: "AI opinion", value: i.ai.rationale, status: "estimated", source: `${i.ai.model} (not verified)` });
    if (native === null) score += { yes: 8, no: -8, unsure: 0 }[i.ai.worth4k];
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const threshold = THRESHOLD[s.mode];
  const worth = score >= threshold;
  let resolution: Resolution = worth ? 2160 : 1080;

  // 720p only where the source itself is limited and saving space was asked for.
  if (!worth && !movie && year !== null && year < 1998 && s.mode === "storage" && !uhd && native !== true) {
    resolution = 720;
    reasons.push("Television of this age usually comes from standard-definition video, so 720p loses little.");
  }

  let limitedBy: string | null = null;
  const limit = s.allow4k ? s.maxResolution : (Math.min(s.maxResolution, 1080) as Resolution);
  if (resolution > limit) {
    limitedBy = s.allow4k ? `Maximum resolution is set to ${resolutionLabel(limit)}` : "4K is disabled";
    resolution = limit;
  }

  const headline = limitedBy
    ? `4K looks worthwhile, but it is limited: ${limitedBy.toLowerCase()}.`
    : resolution === 2160 ? "4K should be a visible improvement worth the extra storage."
    : resolution === 1080 ? "High-quality 1080p is the sensible choice here."
    : "720p is sufficient for this source.";

  return {
    resolution,
    score,
    threshold,
    confidence: native !== null ? "high" : uhd ? "medium" : "low",
    headline,
    reasons,
    facts,
    limitedBy,
    size: estimateSize(m),
  };
}

/** Rough size from typical web/disc encode bitrates; labelled as an estimate in the UI. */
function estimateSize(m: QualityInput["media"]): QualityRecommendation["size"] {
  const episodes = m.type === "tv" ? m.seasons.filter((x) => x.number > 0).reduce((n, x) => n + x.episodes, 0) : 1;
  if (!m.runtime || !episodes) return null;
  const gb = (mbps: number) => (mbps * m.runtime! * 60 * episodes) / 8 / 1000;
  const f = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${n < 10 ? n.toFixed(1) : Math.round(n)} GB`);
  return {
    p2160: `${f(gb(18))} to ${f(gb(55))}`,
    p1080: `${f(gb(5))} to ${f(gb(12))}`,
    basis: `Estimate from ${m.runtime} min${episodes > 1 ? ` × ${episodes} episodes` : ""} at typical bitrates`,
  };
}
