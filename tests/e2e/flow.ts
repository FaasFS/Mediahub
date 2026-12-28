/**
 * End-to-end check of a running app against four REAL Radarr/Sonarr test instances.
 * Needs an empty database, the mock metadata server, and E2E_INSTANCES pointing to a JSON file:
 *   { "radarr": { "url": "...", "key": "..." }, "radarr-anime": ..., "sonarr": ..., "sonarr-anime": ... }
 * Never point this at instances you use: it adds and removes titles.
 */
import { readFileSync } from "node:fs";

const base = process.env.E2E_URL ?? "http://localhost:3210";
const instances: Record<string, { url: string; key: string }> = JSON.parse(readFileSync(process.env.E2E_INSTANCES!, "utf8"));
let failures = 0;
const ok = (name: string, pass: unknown, detail?: unknown) => {
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${pass || detail === undefined ? "" : `\n      ${JSON.stringify(detail)}`}`);
};

class Client {
  cookie = "";
  async call(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(`${base}/api${path}`, {
      method, headers: { cookie: this.cookie, ...(method !== "GET" && { "content-type": "application/json" }), ...headers }, body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    });
    const set = res.headers.get("set-cookie");
    if (set?.startsWith("umh_session=")) this.cookie = set.split(";")[0]!;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  }
}
const arr = async (id: string, path: string) => (await fetch(`${instances[id]!.url}/api/v3${path}`, { headers: { "x-api-key": instances[id]!.key } })).json();
const until = async <T>(run: () => Promise<T | false | undefined>, seconds = 25): Promise<T | undefined> => {
  for (let i = 0; i < seconds * 2; i++) {
    const r = await run();
    if (r) return r;
    await new Promise((s) => setTimeout(s, 500));
  }
};

const admin = new Client();
const guest = new Client();

// --- Authentication ---
ok("API requires a session", (await guest.call("/search?q=dune")).status === 401);
ok("setup creates the first administrator", (await admin.call("/auth/setup", "POST", { username: "admin", password: "correct-horse-1" })).status === 200);
ok("setup works only once", (await guest.call("/auth/setup", "POST", { username: "evil", password: "correct-horse-1" })).status === 409);
ok("cross-origin writes are blocked", (await admin.call("/admin/sync", "POST", {}, { origin: "http://evil.test" })).status === 403);

// --- Instances ---
const form = (id: string, o = {}) => ({
  name: id, url: instances[id]!.url, apiKey: instances[id]!.key, enabled: true, defaultProfileId: null, profile2160: null, profile1080: null, profile720: null,
  languageProfileId: null, rootFolder: null, monitored: true, searchOnAdd: false, minimumAvailability: "released", ...o,
});
for (const id of Object.keys(instances)) {
  const t = await admin.call(`/admin/instances/${id}/test`, "POST", { url: instances[id]!.url, apiKey: instances[id]!.key });
  ok(`${id}: connects and lists live profiles and folders`, t.status === 200 && t.body.profiles.length > 0 && t.body.folders.length === 1, t);
  const s = await admin.call(`/admin/instances/${id}`, "PUT", form(id));
  ok(`${id}: saves`, s.status === 200, s);
}
const wrongKey = await admin.call("/admin/instances/radarr/test", "POST", { url: instances.radarr!.url, apiKey: "0".repeat(32) });
ok("a wrong API key gives a clear error", /API key was rejected/.test(wrongKey.body.error), wrongKey);
const wrongApp = await admin.call("/admin/instances/radarr/test", "POST", { url: instances.sonarr!.url, apiKey: instances.sonarr!.key });
ok("Sonarr in a Radarr slot is refused", /expected Radarr but found Sonarr/.test(wrongApp.body.error), wrongApp);
const meta = await admin.call("/admin/instances/radarr/test", "POST", { url: "http://169.254.169.254", apiKey: "x" });
ok("cloud metadata address is blocked", meta.status === 400 && meta.body.code === "blocked_address", meta);
const steal = await admin.call("/admin/instances/radarr", "PUT", form("radarr", { url: "http://10.255.255.1:7878", apiKey: "" }));
ok("a saved key is never sent to a new URL", steal.body.code === "key_required", steal);

// --- Search ---
const search = async (q: string) => (await admin.call(`/search?${new URLSearchParams({ q })}`)).body;
const top = async (q: string, id: string) => { const r = await search(q); ok(`search "${q}" finds ${id} first`, r.results?.[0]?.id === id, r.results?.map((x: { id: string }) => x.id) ?? r); return r; };
await top("dune", "movie:438631");
await top("attack on titan", "tv:1429");
await top("進撃の巨人", "tv:1429");
await top("shingeki no kyojin", "tv:1429");
await top("jjk", "tv:95479");
await top("lotr", "movie:120");
await top("atack on titen", "tv:1429");
await top("breking bad", "tv:1396");
const dup = await search("attack on titan");
ok("results contain no duplicates", new Set(dup.results.map((r: { id: string }) => r.id)).size === dup.results.length);
const onlyAnime = (await admin.call("/search?q=death%20note&anime=anime")).body.results;
ok("anime filter hides the live-action film", !onlyAnime.some((r: { id: string }) => r.id === "movie:346364"), onlyAnime);

// --- Users and approval ---
await admin.call("/admin/users", "POST", { username: "viewer", password: "correct-horse-2", role: "USER" });
const user = new Client();
ok("a user can sign in", (await user.call("/auth/login", "POST", { username: "viewer", password: "correct-horse-2" })).status === 200);
ok("users cannot reach admin endpoints", (await user.call("/admin/sync", "POST")).status === 403);
ok("users cannot override routing", (await user.call("/requests", "POST", { mediaId: "movie:603", forceAnime: true })).status === 403);
const pend = await user.call("/requests", "POST", { mediaId: "movie:603" });
ok("a user's request waits for approval", pend.body.status === "PENDING", pend);
await new Promise((s) => setTimeout(s, 1500));
ok("nothing reaches Radarr before approval", (await arr("radarr", "/movie?tmdbId=603")).length === 0);
ok("a user cannot approve", (await user.call(`/requests/${pend.body.id}/approve`, "POST")).status === 403);
const appr = await admin.call(`/requests/${pend.body.id}/approve`, "POST", {});
ok("an administrator can approve", appr.status === 200, appr);

// --- Routing to four real instances ---
const race = await Promise.all(Array.from({ length: 6 }, () => admin.call("/requests", "POST", { mediaId: "movie:438631" })));
ok("six simultaneous requests create exactly one", race.filter((r) => r.status === 200).length === 1 && race.filter((r) => r.status === 409).length === 5, race.map((r) => [r.status, r.body.error]));
const spirited = await admin.call("/requests", "POST", { mediaId: "movie:129" });
const bb = await admin.call("/requests", "POST", { mediaId: "tv:1396", seasons: [1, 2] });
const aot = await admin.call("/requests", "POST", { mediaId: "tv:1429" });
for (const [n, r] of Object.entries({ spirited, bb, aot })) ok(`request accepted: ${n}`, r.status === 200, r);

const wait = (id: string, path: string) => until(async () => { const r = await arr(id, path); return r.length ? r[0] : false; });
const matrix = await wait("radarr", "/movie?tmdbId=603");
const dune = await wait("radarr", "/movie?tmdbId=438631");
const chihiro = await wait("radarr-anime", "/movie?tmdbId=129");
const bad = await wait("sonarr", "/series?tvdbId=81189");
const titan = await wait("sonarr-anime", "/series?tvdbId=267440");
ok("approved film is in regular Radarr", matrix);
ok("regular film is in regular Radarr, monitored", dune?.monitored, dune);
ok("anime film is in anime Radarr only", chihiro && (await arr("radarr", "/movie?tmdbId=129")).length === 0);
ok("anime series is in anime Sonarr as type anime", titan?.seriesType === "anime" && (await arr("sonarr", "/series?tvdbId=267440")).length === 0, titan?.seriesType);
const seasons = (bad?.seasons ?? []).filter((s: { monitored: boolean }) => s.monitored).map((s: { seasonNumber: number }) => s.seasonNumber);
ok("only the requested seasons are monitored", JSON.stringify(seasons) === "[1,2]", seasons);
const profile = async (id: string, pid: number) => (await arr(id, "/qualityprofile")).find((p: { id: number }) => p.id === pid)?.name;
ok("Dune uses the 4K profile", (await profile("radarr", dune?.qualityProfileId)) === "Ultra-HD", await profile("radarr", dune?.qualityProfileId));
ok("anime series uses the 1080p profile", (await profile("sonarr-anime", titan?.qualityProfileId)) === "HD-1080p", await profile("sonarr-anime", titan?.qualityProfileId));

// --- Duplicates, overrides, cancellation ---
const again = await admin.call("/requests", "POST", { mediaId: "movie:129", forceAnime: false });
ok("a title cannot be added to the other instance too", again.status === 409, again);
const live = await admin.call("/requests", "POST", { mediaId: "movie:346364" });
const liveArr = await wait("radarr", "/movie?tmdbId=346364");
ok("Japanese live-action goes to regular Radarr", live.status === 200 && (liveArr || (await arr("radarr-anime", "/movie?tmdbId=346364")).length === 0), live);
await until(async () => (await admin.call("/notifications")).body.items.some((n: { title: string }) => n.title.startsWith("Sent: Dune")));
const cancel = await admin.call(`/requests/${race.find((r) => r.status === 200)!.body.id}/cancel`, "POST");
ok("cancelling removes the title from Radarr", cancel.status === 200 && (await arr("radarr", "/movie?tmdbId=438631")).length === 0, cancel);
ok("a cancelled title can be requested again", (await admin.call("/requests", "POST", { mediaId: "movie:438631", forceAnime: true })).status === 200);
ok("an explicit override is honoured", await wait("radarr-anime", "/movie?tmdbId=438631"));

// --- Manual correction ---
await admin.call(`/media/${encodeURIComponent("tv:246")}/classification`, "PUT", { override: true, reason: "test" });
const avatar = (await search("avatar")).results.find((r: { id: string }) => r.id === "tv:246");
ok("a manual correction applies immediately", avatar?.anime.isAnime && avatar.anime.overridden, avatar?.anime);
await admin.call(`/media/${encodeURIComponent("tv:246")}/classification`, "PUT", { override: null });
ok("removing it restores the automatic result", (await search("avatar")).results.find((r: { id: string }) => r.id === "tv:246")?.anime.isAnime === false);

// --- API keys ---
const keys = (body: object) => admin.call("/admin/keys", "PUT", body);
const testKey = (service: string, set: object = {}) => admin.call(`/admin/keys/${service}/test`, "POST", { set });
ok("only administrators can change keys", (await guest.call("/admin/keys", "PUT", { set: { TMDB_API_KEY: "x" } })).status === 401);
ok("the keys in use can be tested", (await testKey("tmdb")).status === 200 && (await testKey("tvdb")).status === 200);
const wrong = [await testKey("tmdb", { TMDB_API_KEY: "wrong" }), await testKey("tvdb", { TVDB_API_KEY: "wrong" })];
ok("a wrong key is reported, and testing saves nothing", wrong.every((r) => r.status === 502) && (await admin.call("/search?q=spirited")).status === 200, wrong);
ok("removing a key switches it off, even if the settings file has it", (await keys({ set: {}, remove: ["TMDB_API_KEY"] })).status === 200 && (await admin.call("/search?q=matrix")).status === 503);
const secret = "saved-in-the-browser-7f3a";
ok("a saved key works at once", (await keys({ set: { TMDB_API_KEY: secret, TVDB_API_KEY: secret } })).status === 200 && (await search("matrix")).results?.[0]?.id === "movie:603");
const keysPage = await (await fetch(`${base}/admin/keys`, { headers: { cookie: admin.cookie } })).text();
ok("the page shows only the end of a saved key", !keysPage.includes(secret) && keysPage.includes("7f3a"));
const refused = await Promise.all([{ ANILIST_CLIENT_ID: "abc" }, { TMDB_API_KEY: "a b" }, { NOPE: "x" }].map((set) => keys({ set })));
ok("invalid values are refused", refused.every((r) => r.status === 400), refused);
ok("AniList works without a token", (await testKey("anilist")).status === 200);
ok("a bad AniList token is reported", (await testKey("anilist", { ANILIST_TOKEN: "invalid" })).status === 502);
await keys({ set: { ANILIST_CLIENT_ID: "12345", ANILIST_TOKEN: "invalid" } });
const fallback = await search("into the spider"); // not searched before, so AniList is really asked
ok("a bad AniList token does not break search", fallback.results?.length > 0 && !fallback.warnings.some((w: string) => /AniList/.test(w)), fallback);
await keys({ set: {}, reset: ["TMDB_API_KEY", "TVDB_API_KEY"], remove: ["ANILIST_CLIENT_ID", "ANILIST_TOKEN"] });
ok("the settings file can be used again", (await testKey("tmdb")).status === 200 && (await fetch(`${base}/admin/keys`, { headers: { cookie: admin.cookie } }).then((r) => r.text())).includes("From the settings file"));

const text = JSON.stringify([await admin.call("/notifications"), await search("dune")]) + (await (await fetch(`${base}/admin`, { headers: { cookie: admin.cookie } })).text());
ok("no API key ever reaches the browser", !Object.values(instances).some((i) => text.includes(i.key)));

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
