/**
 * Runs the whole application on Windows without Docker: PostgreSQL, Redis, the web server and the worker.
 * MediaHub.exe starts it hidden and talks to it over stdin/stdout; it also works from a terminal:
 *   runtime\node.exe app\launcher.mjs            run (Ctrl+C stops it)
 *   runtime\node.exe app\launcher.mjs backup     back up while the app is stopped
 *   runtime\node.exe app\launcher.mjs restore <file.dump>
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { hostname } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parse } from "dotenv";
import { Client } from "pg";

const app = dirname(fileURLToPath(import.meta.url));
const root = dirname(app);
const data = process.env.MEDIAHUB_DATA || join(process.env.LOCALAPPDATA!, "MediaHub");
const dir = { db: join(data, "database"), redis: join(data, "redis"), logs: join(data, "logs"), backups: join(data, "backups") };
const configFile = join(data, "config.env");
const secretsFile = join(data, "secrets.env");
const pgBin = (name: string) => join(root, "postgres", "bin", `${name}.exe`);

/** Lines starting with @ are read by MediaHub.exe. */
const tell = (kind: "status" | "ready" | "error" | "notice", text: string) => console.log(`@${kind} ${text.replace(/\s+/g, " ")}`);

class StartError extends Error {}

function run(file: string, args: string[], env: Record<string, string> = {}): Promise<string> {
  return new Promise((ok, fail) =>
    execFile(file, args, { env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 1e7 }, (e, out, err) =>
      e ? fail(new Error(`${file.split("\\").pop()} failed: ${(err || out || e.message).trim().slice(-600)}`)) : ok(out),
    ),
  );
}

/** pg_ctl leaves a server running that keeps inherited handles open, so its output must go to a file. */
function pgCtl(...args: string[]): Promise<number> {
  return new Promise((ok) => {
    const p = spawn(pgBin("pg_ctl"), ["-D", dir.db, ...args], { stdio: "ignore", windowsHide: true });
    p.on("error", () => ok(-1));
    p.on("exit", (c) => ok(c ?? -1));
  });
}

const canListen = (port: number, host: string) =>
  new Promise<number | false>((ok) => {
    const s = createServer().once("error", () => ok(false));
    s.listen(port, host, () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => ok(p));
    });
  });
const freePort = async () => (await canListen(0, "127.0.0.1")) as number;

function loadConfig() {
  for (const d of [data, ...Object.values(dir)]) if (d !== dir.db) mkdirSync(d, { recursive: true });
  if (!existsSync(configFile)) copyFileSync(join(root, "config.example.env"), configFile);
  if (!existsSync(secretsFile)) {
    // New secrets beside an old database would make it unreadable, so stop instead of guessing.
    if (existsSync(join(dir.db, "PG_VERSION"))) throw new StartError(`secrets.env is missing from ${data}. Restore it from your backup; the database cannot be opened without it.`);
    const hex = (n: number) => randomBytes(n).toString("hex");
    writeFileSync(secretsFile, `# Created automatically. Back this file up: saved API keys cannot be read without it.\nENCRYPTION_KEY=${hex(32)}\nPOSTGRES_PASSWORD=${hex(24)}\nREDIS_PASSWORD=${hex(24)}\n`);
  }
  const config = Object.fromEntries(Object.entries(parse(readFileSync(configFile))).filter(([, v]) => v !== ""));
  const secrets = parse(readFileSync(secretsFile)) as { ENCRYPTION_KEY: string; POSTGRES_PASSWORD: string; REDIS_PASSWORD: string };
  const port = Number(config.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new StartError(`PORT in ${configFile} must be a number from 1 to 65535.`);
  return { config, secrets, port, host: config.HOST ?? "0.0.0.0" };
}
type Loaded = ReturnType<typeof loadConfig>;

/** One previous log is kept, so a crash can still be examined after a restart. */
function logFile(name: string): number {
  const f = join(dir.logs, `${name}.log`);
  if (existsSync(f)) {
    rmSync(`${f}.old`, { force: true });
    renameSync(f, `${f}.old`);
  }
  return openSync(f, "a");
}

async function startDatabase({ secrets }: Loaded): Promise<string> {
  if (!existsSync(join(dir.db, "PG_VERSION"))) {
    tell("status", "Creating the database");
    // Built aside and renamed when complete, so an interrupted first start leaves nothing half-made.
    const temp = `${dir.db}.new`;
    const pw = join(data, "pw.tmp");
    rmSync(temp, { recursive: true, force: true });
    writeFileSync(pw, secrets.POSTGRES_PASSWORD);
    try {
      // A real LC_CTYPE is required: with "C", pg_trgm ignores Japanese and other non-ASCII titles.
      await run(pgBin("initdb"), ["-D", temp, "-U", "umh", "-A", "scram-sha-256", `--pwfile=${pw}`, "--encoding=UTF8", "--locale=C", "--lc-ctype=en-US", "--no-instructions"]);
    } catch (e) {
      // PostgreSQL only opens paths that exist in the code page of this PC.
      if (/[^\x20-\x7e]/.test(data + root)) throw new StartError(`PostgreSQL may not be able to use this folder because of special characters in its name: ${data}. Set the Windows environment variable MEDIAHUB_DATA to a plain folder, for example C:\\MediaHubData, keep the program in a plain folder too, and start MediaHub again. (${(e as Error).message})`);
      throw e;
    } finally {
      rmSync(pw, { force: true });
    }
    rmSync(dir.db, { recursive: true, force: true });
    renameSync(temp, dir.db);
  } else if ((await pgCtl("status")) === 0) await pgCtl("-m", "fast", "-w", "stop"); // left over from a crash

  tell("status", "Starting the database");
  const port = await freePort();
  closeSync(logFile("postgres"));
  ownsDatabase = true;
  const code = await pgCtl("-l", join(dir.logs, "postgres.log"), "-o", `-p ${port} -c listen_addresses=127.0.0.1`, "-w", "-t", "90", "start");
  if (code !== 0) throw new StartError(`The database did not start. See ${join(dir.logs, "postgres.log")}`);
  const url = (name: string) => `postgresql://umh:${secrets.POSTGRES_PASSWORD}@127.0.0.1:${port}/${name}`;
  const c = new Client({ connectionString: url("postgres") });
  await c.connect();
  try {
    if (!(await c.query("SELECT 1 FROM pg_database WHERE datname = 'umh'")).rowCount) await c.query("CREATE DATABASE umh");
  } finally {
    await c.end();
  }
  return url("umh");
}

/** Applies prisma/migrations and records them exactly as `prisma migrate deploy` does, so data can move to Docker. */
async function migrate(url: string) {
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      id VARCHAR(36) PRIMARY KEY NOT NULL, checksum VARCHAR(64) NOT NULL, finished_at TIMESTAMPTZ, migration_name VARCHAR(255) NOT NULL,
      logs TEXT, rolled_back_at TIMESTAMPTZ, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), applied_steps_count INTEGER NOT NULL DEFAULT 0)`);
    const done = new Set((await c.query(`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`)).rows.map((r) => r.migration_name));
    const folder = join(app, "migrations");
    for (const name of readdirSync(folder).sort()) {
      const file = join(folder, name, "migration.sql");
      if (done.has(name) || !existsSync(file)) continue;
      tell("status", "Updating the database");
      const sql = readFileSync(file);
      await c.query("BEGIN");
      try {
        await c.query(sql.toString("utf8"));
        await c.query(`INSERT INTO "_prisma_migrations" (id, checksum, migration_name, finished_at, applied_steps_count) VALUES ($1, $2, $3, now(), 1)`, [randomUUID(), createHash("sha256").update(sql).digest("hex"), name]);
        await c.query("COMMIT");
      } catch (e) {
        await c.query("ROLLBACK");
        throw new StartError(`Database update ${name} failed, and nothing was changed: ${(e as Error).message}`);
      }
    }
  } finally {
    await c.end();
  }
}

async function backup(url: string): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const file = join(dir.backups, `mediahub-${stamp}.dump`);
  await run(pgBin("pg_dump"), ["-Fc", "-f", `${file}.part`, "-d", url]);
  renameSync(`${file}.part`, file);
  for (const old of dumps().slice(0, -7)) rmSync(join(dir.backups, old));
  return file;
}
const dumps = () => readdirSync(dir.backups).filter((f) => /^mediahub-.*\.dump$/.test(f)).sort();

let stopping = false;
/** Set once this copy starts the database: a second copy that gives up must leave the first one's alone. */
let ownsDatabase = false;
const children = new Set<ChildProcess>();

/** Starts a long-running process and restarts it, with a growing delay, if it exits. */
function supervise(name: string, file: string, args: string[], o: { cwd: string; env?: Record<string, string>; stdin?: string }) {
  const log = logFile(name);
  let failures = 0;
  const start = () => {
    const began = Date.now();
    const p = spawn(file, args, { cwd: o.cwd, env: { ...process.env, ...o.env }, stdio: ["pipe", log, log], windowsHide: true });
    children.add(p);
    p.stdin!.on("error", () => {});
    p.stdin!.end(o.stdin ?? "");
    p.on("error", (e) => tell("error", `${name} could not start: ${e.message}`));
    p.on("close", (code) => {
      children.delete(p);
      if (stopping) return;
      failures = Date.now() - began > 60_000 ? 1 : failures + 1;
      if (failures === 5) tell("notice", `The ${name} process keeps stopping (code ${code}). See ${join(dir.logs, `${name}.log`)}`);
      setTimeout(() => !stopping && start(), Math.min(failures * 1000, 30_000));
    });
  };
  start();
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  tell("status", "Stopping");
  const closed = [...children].map((p) => new Promise((ok) => p.once("close", ok)));
  for (const p of children) p.kill();
  await Promise.race([Promise.all(closed), new Promise((ok) => setTimeout(ok, 5000))]);
  if (ownsDatabase && existsSync(join(dir.db, "postmaster.pid"))) await pgCtl("-m", "fast", "-w", "-t", "30", "stop");
  process.exit(code);
}

async function main() {
  const [mode, argument] = process.argv.slice(2);
  const loaded = loadConfig();
  const { config, secrets, port, host } = loaded;
  // Checked before touching the database: another copy may be running on the same data.
  if (!(await canListen(port, host)) || !(await canListen(port, "127.0.0.1")))
    throw new StartError(`Port ${port} is already in use. MediaHub may already be running; otherwise choose another port in the settings.`);

  const url = await startDatabase(loaded);
  if (mode === "backup") {
    console.log(`Backup saved to ${await backup(url)}`);
    return shutdown();
  }
  if (mode === "restore") {
    if (!argument || !existsSync(argument)) throw new StartError("Give the path of an existing .dump file.");
    console.log(`Saved the current state first: ${await backup(url)}`);
    await run(pgBin("pg_restore"), ["--clean", "--if-exists", "--no-owner", "--single-transaction", "-d", url, resolve(argument)]);
    console.log("Restored. You can start MediaHub again.");
    return shutdown();
  }
  if (mode) throw new StartError(`Unknown command: ${mode}`);
  await migrate(url);

  const redisPort = await freePort();
  // The configuration goes through stdin, which keeps the password off the command line.
  supervise("redis", join(root, "redis", "redis-server.exe"), ["-"], {
    cwd: dir.redis,
    stdin: `bind 127.0.0.1\nport ${redisPort}\nrequirepass ${secrets.REDIS_PASSWORD}\nmaxmemory-policy noeviction\nsave 60 1\n`,
  });
  // A port that can still be bound means Redis is not up yet.
  for (let i = 0; i < 100 && !stopping && (await canListen(redisPort, "127.0.0.1")); i++) await new Promise((ok) => setTimeout(ok, 100));
  const env: Record<string, string> = {
    APP_URL: `http://${hostname().toLowerCase()}:${port}`,
    ALLOW_LOOPBACK_TARGETS: "true", // Radarr and Sonarr often run on this same PC
    ...config,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: url,
    REDIS_URL: `redis://:${secrets.REDIS_PASSWORD}@127.0.0.1:${redisPort}`,
    ENCRYPTION_KEY: secrets.ENCRYPTION_KEY,
    PORT: String(port),
    HOSTNAME: host,
  };
  tell("status", "Starting the web server");
  supervise("web", process.execPath, [join(app, "web", "server.js")], { cwd: join(app, "web"), env });
  supervise("worker", process.execPath, [join(app, "worker.mjs")], { cwd: app, env });

  const local = `http://${host === "0.0.0.0" ? "localhost" : host}:${port}`;
  for (let i = 0; ; i++) {
    if (stopping) return;
    if (await fetch(`${local}/api/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false)) break;
    if (i === 90) throw new StartError(`The web server did not start. See ${join(dir.logs, "web.log")}`);
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  tell("ready", local);

  const save = async (manual: boolean) => {
    try {
      const file = await backup(url);
      if (manual) tell("notice", `Backup saved to ${file}`);
    } catch (e) {
      tell("notice", `The backup failed: ${(e as Error).message}`);
    }
  };
  createInterface({ input: process.stdin }).on("line", (l) => {
    if (l.trim() === "stop") void shutdown();
    if (l.trim() === "backup") void save(true);
  });
  const daily = () => {
    const last = dumps().at(-1);
    if (!last || Date.now() - statSync(join(dir.backups, last)).mtimeMs > 86_400_000) void save(false);
  };
  daily();
  setInterval(daily, 3600_000);
}

// MediaHub.exe holds stdin open. If it disappears, stop cleanly rather than keep running unseen.
if (process.env.MEDIAHUB_TRAY) process.stdin.on("end", () => void shutdown());
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => void shutdown());
main().catch((e: Error) => {
  tell("error", e.message);
  if (!(e instanceof StartError)) console.error(e);
  void shutdown(1);
});
