/** An error whose message is safe and useful to show to the caller. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export type UpstreamKind = "timeout" | "network" | "auth" | "not_found" | "rate_limited" | "rejected" | "server" | "invalid";

/** A failed call to an external service. */
export class UpstreamError extends AppError {
  constructor(
    public service: string,
    public kind: UpstreamKind,
    message: string,
  ) {
    super(kind === "not_found" ? 404 : 502, `upstream_${kind}`, `${service}: ${message}`);
  }
  /** Worth retrying later without changing anything. */
  get transient() {
    return ["timeout", "network", "rate_limited", "server"].includes(this.kind);
  }
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
