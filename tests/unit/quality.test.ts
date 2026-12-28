import { describe, expect, it } from "vitest";
import type { QualityProfile } from "@/server/arr/types";
import { hdrInText, recommendQuality, type QualityInput } from "@/server/quality/engine";
import { selectProfile } from "@/server/quality/profiles";

const settings: QualityInput["settings"] = { maxResolution: 2160, allow4k: true, hdrFormats: ["Dolby Vision", "HDR10"], mode: "balanced" };
const uhd = [{ country: "US", kind: "physical" as const, date: "2022-01-11", note: "4K Ultra HD, Dolby Vision" }];
const film = (o: Partial<QualityInput["media"]> = {}): QualityInput["media"] => ({
  type: "movie", year: 2021, genres: ["Science Fiction"], networks: [], votes: 9000, runtime: 155, releases: [], seasons: [], ...o,
});
const show = (o: Partial<QualityInput["media"]> = {}) => film({ type: "tv", genres: ["Drama"], seasons: [{ number: 1, name: "", episodes: 10, airDate: null, poster: null }], ...o });
const rec = (o: Partial<QualityInput>) => recommendQuality({ media: film(), isAnime: false, settings, ...o });

describe("quality recommendation", () => {
  it("recommends 4K for a recent film with a listed UHD release", () => {
    expect(rec({ media: film({ releases: uhd }) }).resolution).toBe(2160);
  });
  it("does not assume 4K for anime series", () => {
    expect(rec({ isAnime: true, media: show({ genres: ["Animation"] }) }).resolution).toBe(1080);
  });
  it("prefers 1080p over a confirmed upscale", () => {
    const r = rec({ media: film({ releases: uhd }), spec: { native4k: false, masterNote: "2K DI", hdrFormats: [], sourceUrl: "https://example.org" } });
    expect(r.resolution).toBe(1080);
    expect(r.confidence).toBe("high");
  });
  it("lets a verified native master beat the anime-series assumption", () => {
    expect(rec({ isAnime: true, media: show({ genres: ["Animation"] }), spec: { native4k: true, masterNote: null, hdrFormats: [], sourceUrl: null } }).resolution).toBe(2160);
  });
  it("never claims a native master it cannot verify", () => {
    for (const media of [film(), film({ releases: uhd }), show(), show({ networks: ["Netflix"] })]) {
      const fact = rec({ media }).facts.find((f) => f.label === "Native 4K master")!;
      expect(fact.status).toBe("unknown");
      expect(rec({ media }).facts.find((f) => f.label === "Risk of an upscale")!.status).not.toBe("verified");
    }
  });
  it("marks AI input as an estimate and gives it no say over verified facts", () => {
    const ai = { likelyNative4k: "likely" as const, worth4k: "yes" as const, rationale: "x", model: "m" };
    const spec = { native4k: false, masterNote: null, hdrFormats: [], sourceUrl: null };
    expect(rec({ ai, spec }).score).toBe(rec({ spec }).score);
    expect(rec({ ai }).facts.find((f) => f.label === "AI opinion")!.status).toBe("estimated");
  });
  it("respects administrator limits and says so", () => {
    const media = film({ releases: uhd });
    expect(rec({ media, settings: { ...settings, allow4k: false } })).toMatchObject({ resolution: 1080, limitedBy: "4K is disabled" });
    expect(rec({ media, settings: { ...settings, maxResolution: 720 } }).resolution).toBe(720);
  });
  it("gets stricter in storage mode and more generous in quality mode", () => {
    const at = (mode: "storage" | "balanced" | "quality") => rec({ settings: { ...settings, mode } }).threshold;
    expect(at("storage")).toBeGreaterThan(at("balanced"));
    expect(at("balanced")).toBeGreaterThan(at("quality"));
  });
  it("suggests 720p only for old television in storage mode", () => {
    const media = show({ year: 1992 });
    expect(rec({ media, settings: { ...settings, mode: "storage" } }).resolution).toBe(720);
    expect(rec({ media }).resolution).toBe(1080);
  });
  it("does not describe hand-drawn series as computer animation", () => {
    const r = rec({ media: show({ genres: ["Animation"], year: 2005 }) });
    expect(r.resolution).toBe(1080);
    expect(r.reasons.join(" ")).not.toMatch(/computer|2K/i);
  });
  it("ignores HDR the setup cannot play", () => {
    const media = film({ releases: uhd });
    expect(rec({ media, settings: { ...settings, hdrFormats: [] } }).score).toBeLessThan(rec({ media }).score);
  });
  it("reads HDR formats from release notes", () => {
    expect(hdrInText("4K UHD, Dolby Vision / HDR10+")).toEqual(["Dolby Vision", "HDR10+"]);
    expect(hdrInText("Blu-ray")).toEqual([]);
  });
});

const q = (id: number, resolution: number, allowed: boolean) => ({ quality: { id, name: `q${id}`, resolution }, allowed });
const profile = (id: number, name: string, cutoff: number, allowed: number[]): QualityProfile => ({
  id, name, cutoff, upgradeAllowed: true,
  items: [q(1, 480, allowed.includes(480)), q(2, 720, allowed.includes(720)), { id: 1003, name: "WEB 1080p", items: [q(3, 1080, true)], allowed: allowed.includes(1080) }, q(4, 2160, allowed.includes(2160))],
});
const none = { profile2160: null, profile1080: null, profile720: null, defaultProfileId: null };

describe("profile selection", () => {
  const all = [profile(1, "Any", 1, [480, 720, 1080, 2160]), profile(2, "HD", 1003, [720, 1080]), profile(3, "HD-1080p", 1003, [1080]), profile(4, "UHD", 4, [2160])];
  it("picks the profile that tops out at the target, reading grouped qualities", () => {
    expect(selectProfile(all, 2160, none)!.name).toBe("UHD");
    expect(selectProfile(all, 1080, none)!.name).toBe("HD-1080p");
  });
  it("falls back to the best profile below the target", () => {
    expect(selectProfile(all.slice(1, 3), 2160, none)!.name).toBe("HD-1080p");
  });
  it("honours the administrator's mapping", () => {
    expect(selectProfile(all, 1080, { ...none, profile1080: 2 })!.name).toBe("HD");
  });
  it("ignores a mapping to a profile that was deleted", () => {
    expect(selectProfile(all, 1080, { ...none, profile1080: 99 })!.name).toBe("HD-1080p");
  });
  it("uses the default when nothing fits", () => {
    expect(selectProfile([all[3]!, all[0]!], 720, { ...none, defaultProfileId: 1 })!.name).toBe("Any");
  });
  it("returns null without profiles", () => expect(selectProfile([], 1080, none)).toBeNull());
});
