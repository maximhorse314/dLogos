import type { MomentType } from "@/interfaces/campaignSocialFeed";
import type { NominationContext } from "./nominationContext";

function momentFacts(type: MomentType, payload: Record<string, unknown>): string {
  switch (type) {
    case "milestone":
      return `The campaign just passed ${payload.threshold} votes (currently ${payload.current_count}).`;
    case "comment":
      return `A supporter left this comment: "${payload.comment ?? ""}".`;
    case "video":
      return "A supporter submitted a video backing this nomination.";
    case "catalyst":
      return `${payload.name ?? "A notable figure"} (${payload.descriptor ?? "supporter"}) just amplified the campaign.`;
    case "generic":
      return `${payload.headline ?? ""}. ${payload.body ?? ""}`.trim();
  }
}

export function buildMomentPrompt(
  type: MomentType,
  payload: Record<string, unknown>,
  ctx: NominationContext
): string {
  // Voice, length, and humanizer rules live in the system prompt (draft.ts);
  // this is just the campaign + moment facts the model writes about.
  return [
    `CAMPAIGN: Get ${ctx.guestName} (@${ctx.xHandle}) on ${ctx.podcastName}. Current votes: ${ctx.voteCount}.`,
    `MOMENT: ${momentFacts(type, payload)}`,
    "",
    "Write the post for this moment.",
  ].join("\n");
}
