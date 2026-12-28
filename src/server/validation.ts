import { z } from "zod";
import { KEY_NAMES } from "@/lib/api-keys";

export const password = z.string().min(10, "must be at least 10 characters").max(200);
export const newCredentials = z.object({
  username: z.string().trim().regex(/^[a-zA-Z0-9._-]{3,32}$/, "use 3 to 32 letters, digits, dots, dashes or underscores"),
  password,
});

/** Typed API keys. No spaces or control characters: these values end up in request headers. */
export const keyValues = z
  .partialRecord(z.enum(KEY_NAMES), z.string().trim().min(1).max(4000).regex(/^[\x21-\x7e]+$/, "must not contain spaces or special characters"))
  .refine((k) => !k.ANILIST_CLIENT_ID || /^\d{1,10}$/.test(k.ANILIST_CLIENT_ID), "The AniList client ID is a number.")
  .refine((k) => !k.IMDB_DATASETS_ENABLED || ["true", "false"].includes(k.IMDB_DATASETS_ENABLED), "Must be true or false.");