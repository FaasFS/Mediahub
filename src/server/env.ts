import { z } from "zod";

const flag = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");
const optional = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  APP_URL: z.url(),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/, "must be 64 hex characters (openssl rand -hex 32)"),
  TRUST_PROXY: flag,
  ALLOW_LOOPBACK_TARGETS: flag,
  ARR_ALLOWED_HOSTS: optional,
  TMDB_API_KEY: optional,
  TMDB_BASE_URL: z.string().default("https://api.themoviedb.org/3"),
  TVDB_API_KEY: optional,
  TVDB_PIN: optional,
  TVDB_BASE_URL: z.string().default("https://api4.thetvdb.com/v4"),
  ANILIST_URL: z.string().default("https://graphql.anilist.co"),
  ANILIST_CLIENT_ID: optional,
  ANILIST_TOKEN: optional,
  MAL_CLIENT_ID: optional,
  IMDB_DATASETS_ENABLED: flag,
  ANTHROPIC_API_KEY: optional,
  ANTHROPIC_MODEL: z.string().default("claude-opus-5-6"),
});

export type Env = z.infer<typeof schema>;
let parsed: Env | undefined;

/** Lazy, so `next build` works without runtime configuration. */
export function env(): Env {
  if (parsed) return parsed;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const list = result.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${list}`);
  }
  return (parsed = result.data);
}
