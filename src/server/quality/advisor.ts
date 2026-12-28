import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { MediaDetails } from "@/lib/types";
import { env } from "../env";
import { getKeys } from "../keys";
import type { AiEstimate } from "./engine";

const Opinion = z.object({
  likelyNative4k: z.enum(["likely", "unlikely", "unknown"]),
  worth4k: z.enum(["yes", "no", "unsure"]),
  rationale: z.string(),
});

const SYSTEM = `You advise a home media library on whether a title is worth storing in 4K rather than high-quality 1080p.
You are giving an opinion, not a specification. Do not state camera models, intermediate resolutions, release dates or HDR formats unless they appear in the supplied metadata.
Use "unknown" and "unsure" whenever you are not confident. Write the rationale as one or two plain sentences.`;

export interface QualityAdvisor {
  enabled(): Promise<boolean>;
  /** Returns null when no usable opinion was produced; the rule engine works without one. */
  advise(m: MediaDetails, isAnime: boolean): Promise<AiEstimate | null>;
}

/** Optional. Sends only public metadata about the title, never anything about the library or its users. */
export class ClaudeQualityAdvisor implements QualityAdvisor {
  enabled = async () => Boolean((await getKeys()).ANTHROPIC_API_KEY);

  async advise(m: MediaDetails, isAnime: boolean): Promise<AiEstimate | null> {
    const client = new Anthropic({ apiKey: (await getKeys()).ANTHROPIC_API_KEY, timeout: 90_000 });
    const model = env().ANTHROPIC_MODEL;
    const response = await client.messages.parse({
      model,
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(Opinion) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: JSON.stringify({
            title: m.title, originalTitle: m.originalTitle, type: m.type, year: m.year, anime: isAnime, genres: m.genres,
            studios: m.studios, networks: m.networks, crew: m.crew,
            releaseNotes: m.releases.filter((r) => r.note).slice(0, 30),
          }),
        },
      ],
    });
    if (response.stop_reason !== "end_turn" || !response.parsed_output) return null;
    return { ...response.parsed_output, rationale: response.parsed_output.rationale.slice(0, 500), model };
  }
}

export const advisor: QualityAdvisor = new ClaudeQualityAdvisor();
