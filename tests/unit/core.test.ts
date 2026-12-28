import { beforeAll, describe, expect, it } from "vitest";
import type { Movie, QueueRecord, Series } from "@/server/arr/types";
import { decrypt, encrypt, hashPassword, verifyPassword } from "@/server/crypto";
import { acronyms, normalize, similarity, titleScore } from "@/server/metadata/text";
import { isBlockedIp, parseTargetUrl } from "@/server/net";
import { PROVIDERS } from "@/server/notifications/providers";
import { deriveMovie, deriveSeries } from "@/server/requests/status";

beforeAll(() => {
  Object.assign(process.env, { DATABASE_URL: "x", REDIS_URL: "x", APP_URL: "http://localhost:3000", ENCRYPTION_KEY: "ab".repeat(32), ALLOW_LOOPBACK_TARGETS: "false" });
});

describe("SSRF policy", () => {
  it("allows LAN and public addresses", () => {
    for (const ip of ["192.168.1.5", "10.0.0.2", "172.18.0.4", "8.8.8.8", "fd12:3456::1", "100.64.0.1"]) expect(isBlockedIp(ip, false), ip).toBe(false);
  });
  it("blocks metadata, link-local, loopback and mapped forms", () => {
    for (const ip of ["169.254.169.254", "::ffff:169.254.169.254", "fd00:ec2::254", "fe80::1", "127.0.0.1", "::1", "0.0.0.0", "224.0.0.1", "junk"]) expect(isBlockedIp(ip, false), ip).toBe(true);
  });
  it("rejects unsafe URL forms, including encoded IPs", () => {
    for (const u of ["file:///etc/passwd", "ftp://10.0.0.1", "http://user:pw@10.0.0.1", "http://10.0.0.1/?x=1", "http://0x7f000001:7878", "http://2130706433", "http://[::1]:7878", "http://169.254.169.254", "nope"])
      expect(() => parseTargetUrl(u), u).toThrow();
  });
  it("normalises a valid URL and keeps the URL base", () => {
    expect(parseTargetUrl(" http://192.168.1.5:7878/radarr/ ")).toBe("http://192.168.1.5:7878/radarr");
  });
  it("accepts only real Discord webhook hosts", () => {
    const ok = (u: string) => PROVIDERS.discord!.schema.safeParse({ webhookUrl: u }).success;
    expect(ok("https://discord.com/api/webhooks/123/abc-DEF")).toBe(true);
    expect(ok("https://discord.com.evil.test/api/webhooks/123/abc")).toBe(false);
    expect(ok("http://10.0.0.1/api/webhooks/123/abc")).toBe(false);
  });
});

describe("secrets", () => {
  it("round-trips, and binds a ciphertext to its record", () => {
    const c = encrypt("key", "instance:radarr");
    expect(c).not.toContain("key");
    expect(decrypt(c, "instance:radarr")).toBe("key");
    expect(() => decrypt(c, "instance:sonarr")).toThrow();
  });
  it("verifies passwords", async () => {
    const h = await hashPassword("correct horse");
    expect(await verifyPassword("correct horse", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
});

describe("title matching", () => {
  it("normalises accents and punctuation but keeps Japanese intact", () => {
    expect(normalize("Amélie: Le Fabuleux!")).toBe("amelie le fabuleux");
    expect(normalize("ガンダム")).toBe("ガンダム");
    expect(normalize("進撃の巨人")).toBe("進撃の巨人");
  });
  it("creates abbreviations", () => {
    expect(acronyms("The Lord of the Rings: The Two Towers")).toEqual(["tlotr", "lotr"]);
    expect(acronyms("Attack on Titan")).toEqual(["aot"]);
  });
  it("tolerates typos", () => {
    expect(similarity("atack on titan", "attack on titan")).toBeGreaterThan(0.6);
    expect(similarity("breking bad", "breaking bad")).toBeGreaterThan(0.5);
  });
  it("orders exact, prefix, partial and unrelated", () => {
    const s = (t: string) => titleScore("dune", t);
    expect(s("dune")).toBeGreaterThan(s("dune part two"));
    expect(s("dune part two")).toBeGreaterThan(s("jodorowskys dune"));
    expect(s("jodorowskys dune")).toBeGreaterThan(s("titanic"));
  });
});

describe("status derivation", () => {
  const movie = (o: Partial<Movie> = {}): Movie => ({ id: 1, title: "", year: 2020, tmdbId: 1, monitored: true, hasFile: false, isAvailable: true, ...o });
  const rec = (o: Partial<QueueRecord> = {}): QueueRecord => ({ id: 1, movieId: 1, title: "", status: "downloading", size: 100, sizeleft: 25, ...o });

  it("follows a movie through its life", () => {
    expect(deriveMovie(movie({ isAvailable: false }), []).status).toBe("MONITORED");
    expect(deriveMovie(movie(), []).status).toBe("SEARCHING");
    expect(deriveMovie(movie(), [rec()])).toEqual({ status: "DOWNLOADING", message: "Downloading (75%)" });
    expect(deriveMovie(movie({ hasFile: true }), [rec()]).status).toBe("AVAILABLE");
  });
  it("reports the reason for a failure", () => {
    expect(deriveMovie(movie(), [rec({ status: "failed", errorMessage: "Disk full" })])).toEqual({ status: "FAILED", message: "Download failed: Disk full" });
  });
  it("does not fail while another release is still downloading", () => {
    expect(deriveMovie(movie(), [rec({ status: "failed" }), rec({ id: 2 })]).status).toBe("DOWNLOADING");
  });
  it("ignores other titles in the queue", () => expect(deriveMovie(movie(), [rec({ movieId: 9 })]).status).toBe("SEARCHING"));

  const season = (n: number, files: number, aired: number) => ({ seasonNumber: n, monitored: true, statistics: { episodeFileCount: files, episodeCount: aired, totalEpisodeCount: 12 } });
  const series = (seasons: Series["seasons"]): Series => ({ id: 5, title: "", year: 2020, tvdbId: 1, monitored: true, seasons });
  it("judges a series by the requested seasons, ignoring specials", () => {
    const s = series([season(0, 0, 9), season(1, 12, 12), season(2, 3, 12)]);
    expect(deriveSeries(s, [], [1]).status).toBe("AVAILABLE");
    expect(deriveSeries(s, [], []).status).toBe("SEARCHING");
    expect(deriveSeries(series([season(1, 0, 0)]), [], []).status).toBe("MONITORED");
  });
});
