import type { z } from "zod";
import { currentUser, type SessionUser } from "./auth";
import { env } from "./env";
import { AppError } from "./errors";
import { rateLimit } from "./redis";

interface Options<B extends z.ZodType, A extends "public" | "user" | "admin"> {
  auth: A;
  body?: B;
  /** Requests per minute per user (or per client for public routes). */
  perMinute?: number;
}

interface Context<B, A> {
  req: Request;
  user: A extends "public" ? SessionUser | null : SessionUser;
  body: B;
  params: Record<string, string>;
  query: URLSearchParams;
}

/** The client address is only meaningful behind a proxy we were told to trust. */
export function clientId(req: Request): string {
  if (!env().TRUST_PROXY) return "direct";
  // The last entry was appended by our own proxy; earlier ones are client-controlled.
  return req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

function assertSameOrigin(req: Request) {
  if (["GET", "HEAD"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  // Compared with Host as well, so the app works by LAN IP as well as through APP_URL.
  const allowed = [new URL(env().APP_URL).host, req.headers.get("host")];
  if ((origin && !allowed.includes(URL.canParse(origin) ? new URL(origin).host : "")) || site === "cross-site")
    throw new AppError(403, "bad_origin", "Cross-origin request blocked.");
}

export function route<B extends z.ZodType, A extends "public" | "user" | "admin">(
  opts: Options<B, A>,
  handler: (ctx: Context<z.infer<B>, A>) => Promise<unknown>,
) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const user = await currentUser();
      if (opts.auth !== "public" && !user) throw new AppError(401, "unauthenticated", "Please sign in.");
      if (opts.auth === "admin" && user!.role !== "ADMIN") throw new AppError(403, "forbidden", "Administrators only.");
      const url = new URL(req.url);
      await rateLimit(`api:${user?.id ?? clientId(req)}:${opts.perMinute ? url.pathname : "all"}`, opts.perMinute ?? 240, 60);

      let body: unknown;
      if (opts.body) {
        if (!req.headers.get("content-type")?.includes("application/json"))
          throw new AppError(415, "bad_content_type", "Expected a JSON body.");
        const parsed = opts.body.safeParse(await req.json().catch(() => undefined));
        if (!parsed.success) {
          const i = parsed.error.issues[0];
          throw new AppError(400, "invalid_input", i ? `${i.path.join(".") || "body"}: ${i.message}` : "Invalid input.");
        }
        body = parsed.data;
      }
      const result = await handler({ req, user: user as never, body: body as z.infer<B>, params: await ctx.params, query: url.searchParams });
      return result instanceof Response ? result : Response.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof AppError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
      console.error("[api]", req.method, new URL(req.url).pathname, e);
      return Response.json({ error: "Something went wrong. Check the server log.", code: "internal" }, { status: 500 });
    }
  };
}
