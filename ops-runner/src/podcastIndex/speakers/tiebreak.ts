// ops-runner/src/podcastIndex/speakers/tiebreak.ts
// Spec §6.2 Step 3: two candidates over the threshold but too close. One LLM
// call sees both bios and the episode's quote and returns one profile or
// neither. "Neither" leaves the row ambiguous for an admin.
import { SpeakerTiebreakSchema } from "@/schemas/podcast-index";
import type { Generate, LlmUsage } from "./llm";
import { profileName, type ResolverProfile } from "./profiles";

export interface TiebreakInput {
  name: string;
  descriptor: string;
  evidence: string;
  showName: string;
  episodeTitle: string;
}

const BIO_CHARS = 400;
const option = (p: ResolverProfile) =>
  `${profileName(p)}${p.x_handle ? ` (${p.x_handle})` : ""}: ${(p.bio ?? "no bio").slice(0, BIO_CHARS)}`;

export async function breakTie(
  generate: Generate,
  input: TiebreakInput,
  a: ResolverProfile,
  b: ResolverProfile,
): Promise<{ profileId: string | null; usage: LlmUsage }> {
  const { data, usage } = await generate({
    promptKey: "speakers.resolve_tiebreak",
    schema: SpeakerTiebreakSchema,
    variables: {
      name: input.name,
      descriptor: input.descriptor || "(nothing)",
      evidence: input.evidence,
      show_name: input.showName,
      episode_title: input.episodeTitle,
      option_a: option(a),
      option_b: option(b),
    },
  });
  return { profileId: data.choice === "A" ? a.id : data.choice === "B" ? b.id : null, usage };
}
