import Anthropic from "@anthropic-ai/sdk";
import type { ServiceId } from "@/lib/api-keys";
import { env } from "../env";
import { AppError } from "../errors";
import type { Keys } from "../keys";
import { anilist } from "./anilist";
import { mal } from "./mal";
import { tmdb } from "./tmdb";
import { tvdb } from "./tvdb";

const need = (key: string | undefined): string => {
  if (!key) throw new AppError(400, "key_required", "Enter a key first.");
  return key;
};

/** Makes one harmless call with the given keys. Returns a sentence for the administrator, or throws. */
export async function checkKeys(service: ServiceId, k: Keys): Promise<string> {
  switch (service) {
    case "tmdb":
      await tmdb.check(need(k.TMDB_API_KEY));
      return "TMDB accepted this key.";
    case "tvdb":
      await tvdb.check(need(k.TVDB_API_KEY), k.TVDB_PIN);
      return "TVDB accepted this key.";
    case "anilist":
      return anilist.check(k.ANILIST_TOKEN);
    case "mal":
      await mal.check(need(k.MAL_CLIENT_ID));
      return "MyAnimeList accepted this client ID.";
    case "anthropic": {
      const model = env().ANTHROPIC_MODEL;
      try {
        // Looking up a model costs nothing.
        await new Anthropic({ apiKey: need(k.ANTHROPIC_API_KEY), timeout: 15_000, maxRetries: 0 }).models.retrieve(model);
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw new AppError(502, "upstream_auth", "Anthropic: the API key was rejected.");
        if (e instanceof Anthropic.NotFoundError) throw new AppError(502, "upstream_not_found", `Anthropic: this key works, but cannot use the model ${model}.`);
        if (e instanceof Anthropic.APIError) throw new AppError(502, "upstream", `Anthropic: ${e.status ? `request failed (HTTP ${e.status}).` : "connection failed."}`);
        throw e;
      }
      return `Anthropic accepted this key, and ${model} is available.`;
    }
    case "imdb":
      throw new AppError(400, "no_key", "IMDb ratings need no key.");
  }
}
