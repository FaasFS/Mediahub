import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent, fetch as undiciFetch } from "undici";
import { env } from "./env";
import { AppError, UpstreamError, type UpstreamKind } from "./errors";

/**
 * SSRF policy for administrator-supplied URLs. Radarr and Sonarr normally live on a private LAN,
 * so private ranges must stay reachable. What is never legitimate: cloud metadata / link-local,
 * multicast, unspecified and reserved ranges, and (by default) this container's own loopback.
 */
export function isBlockedIp(ip: string, allowLoopback: boolean): boolean {
  let addr: ipaddr.IPv4 | ipaddr.IPv6;
  try {
    addr = ipaddr.process(ip); // also unwraps ::ffff:a.b.c.d
  } catch {
    return true;
  }
  const range = addr.range();
  if (range === "loopback") return !allowLoopback;
  if (addr.toString() === "fd00:ec2::254") return true; // AWS metadata over IPv6
  return !["unicast", "private", "uniqueLocal", "carrierGradeNat"].includes(range);
}

/** Validates the shape of a target URL and returns it normalised (no trailing slash). */
export function parseTargetUrl(input: string): string {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    throw new AppError(400, "bad_url", "Enter a full URL such as http://192.168.1.10:7878");
  }
  if (!["http:", "https:"].includes(u.protocol)) throw new AppError(400, "bad_url", "Only http and https URLs are allowed.");
  if (u.username || u.password) throw new AppError(400, "bad_url", "Do not put credentials in the URL.");
  if (u.search || u.hash) throw new AppError(400, "bad_url", "The URL must not contain a query string or fragment.");
  const allowed = env().ARR_ALLOWED_HOSTS?.split(",").map((h) => h.trim().toLowerCase());
  if (allowed && !allowed.includes(u.hostname.toLowerCase()))
    throw new AppError(400, "bad_url", `Host "${u.hostname}" is not listed in ARR_ALLOWED_HOSTS.`);
  const literal = u.hostname.replace(/^\[|\]$/g, "");
  if (ipaddr.isValid(literal) && isBlockedIp(literal, env().ALLOW_LOOPBACK_TARGETS))
    throw new AppError(400, "blocked_address", blockedMessage(literal));
  return (u.origin + u.pathname).replace(/\/+$/, "");
}

const blockedMessage = (host: string) =>
  `Address ${host} is blocked. In Docker, use the server's LAN IP or container name instead of localhost.`;

/** Checks the resolved IP at connection time, so DNS rebinding cannot bypass the policy. */
let guarded: Agent | undefined;
const guardedAgent = () =>
  (guarded ??= new Agent({
    connect: {
      timeout: 6000,
      lookup(hostname, options, cb) {
        dnsLookup(hostname, { ...options, all: true }, (err, addrs) => {
          if (err) return cb(err, "", 4);
          const list = addrs as LookupAddress[];
          const ok = list.filter((a) => !isBlockedIp(a.address, env().ALLOW_LOOPBACK_TARGETS));
          if (!ok.length) return cb(Object.assign(new Error(blockedMessage(hostname)), { code: "EBLOCKED" }), "", 4);
          if (options.all) (cb as unknown as (e: null, a: LookupAddress[]) => void)(null, ok);
          else cb(null, ok[0]!.address, ok[0]!.family);
        });
      },
    },
  }));

export interface FetchOptions {
  service: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  /** Apply the SSRF policy (for administrator-configured targets). */
  guarded?: boolean;
  /** Turns an error body into a readable message. */
  errorMessage?: (body: unknown) => string | undefined;
}

const NETWORK: Record<string, string> = {
  ECONNREFUSED: "connection refused. Is it running, and is the port right?",
  ENOTFOUND: "host name could not be resolved.",
  EAI_AGAIN: "host name could not be resolved.",
  EHOSTUNREACH: "host is unreachable.",
  ENETUNREACH: "network is unreachable.",
  ECONNRESET: "connection was reset.",
  UND_ERR_SOCKET: "connection was closed unexpectedly.",
};

export async function fetchJson<T>(url: string, o: FetchOptions): Promise<T> {
  let res;
  let text: string;
  try {
    res = await undiciFetch(url, {
      method: o.method ?? "GET",
      headers: { accept: "application/json", ...(o.body !== undefined && { "content-type": "application/json" }), ...o.headers },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
      signal: AbortSignal.timeout(o.timeoutMs ?? 12_000),
      redirect: "manual",
      ...(o.guarded && { dispatcher: guardedAgent() }),
    });
    text = await res.text();
  } catch (e) {
    const err = e as Error & { cause?: { code?: string; message?: string } };
    const code = err.cause?.code ?? "";
    if (err.name === "TimeoutError" || code.includes("TIMEOUT") || code === "ETIMEDOUT")
      throw new UpstreamError(o.service, "timeout", "did not respond in time.");
    if (code === "EBLOCKED") throw new UpstreamError(o.service, "rejected", err.cause!.message!);
    throw new UpstreamError(o.service, "network", NETWORK[code] ?? `connection failed${code ? ` (${code})` : ""}.`);
  }
  if (res.status >= 300 && res.status < 400)
    throw new UpstreamError(o.service, "invalid", "answered with a redirect. Check http/https and the URL base (e.g. /radarr).");

  let body: unknown;
  let isJson = true;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    isJson = false;
  }
  if (!res.ok) {
    const kind: UpstreamKind =
      res.status === 401 || res.status === 403 ? "auth"
      : res.status === 404 ? "not_found"
      : res.status === 429 ? "rate_limited"
      : res.status >= 500 ? "server"
      : "rejected";
    const detail =
      (isJson && o.errorMessage?.(body)) ||
      { auth: "the API key was rejected.", not_found: "not found.", rate_limited: "rate limit reached.", server: `internal error (HTTP ${res.status}).`, rejected: `request rejected (HTTP ${res.status}).` }[
        kind as "auth"
      ];
    throw new UpstreamError(o.service, kind, detail);
  }
  if (!isJson) throw new UpstreamError(o.service, "invalid", "did not return JSON. Check the URL.");
  return body as T;
}
