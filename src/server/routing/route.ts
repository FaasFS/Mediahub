import type { AnimeClassification, MediaKind } from "@/lib/types";

export const SLOTS = {
  radarr: { kind: "movie", anime: false, app: "Radarr", label: "Regular Movies" },
  "radarr-anime": { kind: "movie", anime: true, app: "Radarr", label: "Anime Movies" },
  sonarr: { kind: "tv", anime: false, app: "Sonarr", label: "Regular TV Series" },
  "sonarr-anime": { kind: "tv", anime: true, app: "Sonarr", label: "Anime Series" },
} as const satisfies Record<string, { kind: MediaKind; anime: boolean; app: "Radarr" | "Sonarr"; label: string }>;

export type SlotId = keyof typeof SLOTS;
export const SLOT_IDS = Object.keys(SLOTS) as SlotId[];
export const isSlot = (s: string): s is SlotId => s in SLOTS;

export interface RouteDecision {
  slot: SlotId;
  anime: boolean;
  overridden: boolean;
  /** True when the classification is too uncertain to send without a human decision. */
  needsReview: boolean;
  reason: string;
}

const WORDS = { DEFINITELY: "definitely anime", LIKELY: "likely anime", POSSIBLY: "possibly anime", NOT: "not anime" };

/** The only place that decides between regular and anime. forceAnime must come from an administrator. */
export function decideRoute(type: MediaKind, c: AnimeClassification, forceAnime?: boolean): RouteDecision {
  const anime = forceAnime ?? c.isAnime;
  const slot: SlotId = type === "movie" ? (anime ? "radarr-anime" : "radarr") : anime ? "sonarr-anime" : "sonarr";
  const overridden = forceAnime !== undefined && forceAnime !== c.isAnime;
  const needsReview = forceAnime === undefined && c.level === "POSSIBLY";
  const basis = c.overridden ? `Classification set by an administrator: ${WORDS[c.level]}` : `Classified as ${WORDS[c.level]} (${c.score}/100)`;
  const reason =
    forceAnime !== undefined
      ? `Administrator chose the ${anime ? "anime" : "regular"} route. ${basis}.`
      : needsReview
        ? `${basis}. Too uncertain to route automatically; an administrator must confirm.`
        : `${basis}.`;
  return { slot, anime, overridden, needsReview, reason };
}
