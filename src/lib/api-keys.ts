export type KeyName =
  | "TMDB_API_KEY" | "TVDB_API_KEY" | "TVDB_PIN" | "ANILIST_CLIENT_ID" | "ANILIST_TOKEN" | "MAL_CLIENT_ID" | "ANTHROPIC_API_KEY" | "IMDB_DATASETS_ENABLED";
export type ServiceId = "tmdb" | "tvdb" | "anilist" | "mal" | "anthropic" | "imdb";

export interface KeyField { name: KeyName; label: string; hint?: string; secret: boolean; toggle?: boolean }
export interface KeyService { id: ServiceId; label: string; need: "Required" | "Recommended" | "Optional"; about: string; link?: [label: string, url: string]; fields: KeyField[] }

/** Every key the app can use for metadata, in the order shown under Administration. */
export const KEY_SERVICES: KeyService[] = [
  { id: "tmdb", label: "TMDB", need: "Required", about: "Search, details and discovery.", link: ["Get a free key", "https://www.themoviedb.org/settings/api"],
    fields: [{ name: "TMDB_API_KEY", label: "API key", hint: "The API key or the longer API Read Access Token", secret: true }] },
  { id: "tvdb", label: "TVDB", need: "Recommended", about: "Finds titles by alias and improves anime detection.", link: ["Get a key", "https://thetvdb.com/api-information"],
    fields: [{ name: "TVDB_API_KEY", label: "API key", secret: true }, { name: "TVDB_PIN", label: "Subscriber PIN", hint: "Only for user-supported keys", secret: true }] },
  { id: "anilist", label: "AniList", need: "Optional", about: "Anime matching already works without a key, and a token does not make it faster. If you use one, it gives almost full access to your AniList account, so leave it empty unless you want requests made as you.",
    link: ["Create a client", "https://anilist.co/settings/developer"],
    fields: [
      { name: "ANILIST_CLIENT_ID", label: "Client ID", hint: "Set the client's redirect URL to https://anilist.co/api/v2/oauth/pin", secret: false },
      { name: "ANILIST_TOKEN", label: "Access token", hint: "Valid for one year", secret: true },
    ] },
  { id: "mal", label: "MyAnimeList", need: "Optional", about: "Adds MyAnimeList scores.", link: ["Create a client ID", "https://myanimelist.net/apiconfig"],
    fields: [{ name: "MAL_CLIENT_ID", label: "Client ID", secret: true }] },
  { id: "anthropic", label: "Anthropic (Claude)", need: "Optional", about: "For the AI opinion on quality, billed by Anthropic. Also switch it on under Approval and quality.", link: ["Get a key", "https://platform.claude.com/settings/keys"],
    fields: [{ name: "ANTHROPIC_API_KEY", label: "API key", secret: true }] },
  { id: "imdb", label: "IMDb ratings", need: "Optional", about: "IMDb has no free API, so there is no key. This downloads its official ratings file daily, for personal, non-commercial use only.",
    fields: [{ name: "IMDB_DATASETS_ENABLED", label: "Import IMDb ratings", secret: false, toggle: true }] },
];

export const KEY_NAMES = KEY_SERVICES.flatMap((s) => s.fields.map((f) => f.name)) as [KeyName, ...KeyName[]];

/** What the browser may know about a key: where it comes from, never the secret itself. */
export interface KeyState {
  source: "saved" | "file" | "removed" | "none";
  /** The whole value if it is not secret, otherwise its last characters. */
  preview: string | null;
  /** The settings file has a value too, so removing the saved one can fall back to it. */
  inFile: boolean;
  unreadable: boolean;
}
export type KeyStates = Record<KeyName, KeyState>;
