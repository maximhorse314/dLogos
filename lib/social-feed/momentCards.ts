import type { MomentType } from "@/interfaces/campaignSocialFeed";
import type { CandidateData, CandidateKind, NominationPair } from "@/lib/share-templates/shared/types";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import type { NominationContext } from "./nominationContext";

/**
 * The share cards a social-feed moment can post, drawn by the same candidate
 * families as the admin hub and the public share sections (lib/canvas-share/
 * candidates). The moment's own card comes FIRST (it is the suggestion); the
 * campaign cards that need nothing but the pair and its count follow, so an
 * admin can always switch to one of those.
 *
 * Every field is a fact from the moment or the campaign, or absent. A card
 * whose fact is missing is still returned: the panel asks `availability` and
 * shows it withheld with the reason rather than drawing it hollow.
 */

/** The candidate family each moment type is drawn with. */
export const MOMENT_CARD_KIND: Record<MomentType, CandidateKind> = {
  milestone: "nomination-milestone",
  comment: "nomination-voices",
  video: "nomination-video",
  catalyst: "nomination-catalyst",
  generic: "nomination-generic",
};

/** The campaign-only cards offered after the moment's own (freeform offers only these). */
const CAMPAIGN_KINDS = ["nomination-default", "nomination-milestone", "nomination-invitation"] as const;

function text(v: unknown): string | null {
  if (typeof v !== "string") return v == null ? null : String(v);
  const t = v.trim();
  return t ? t : null;
}

function count(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function pairOf(ctx: NominationContext): NominationPair {
  return {
    guest: { name: ctx.guestName, imageUrl: ctx.guestImageUrl },
    podcast: { name: ctx.podcastName, imageUrl: ctx.podcastImageUrl },
  };
}

function momentCard(type: MomentType, payload: Record<string, unknown>, ctx: NominationContext): CandidateData {
  const pair = pairOf(ctx);
  switch (type) {
    case "milestone":
      return { kind: "nomination-milestone", data: { ...pair, votes: count(payload.current_count, ctx.voteCount) } };
    case "comment": {
      const quote = text(payload.comment);
      return {
        kind: "nomination-voices",
        data: {
          ...pair,
          quotes: quote ? [{ text: quote, name: text(payload.signer_name) ?? "A supporter", imageUrl: null, role: "fan" }] : [],
        },
      };
    }
    case "video":
      return {
        kind: "nomination-video",
        data: { ...pair, thumbnailUrl: resolveShowImage(text(payload.thumbnail_url)), fan: null },
      };
    case "catalyst": {
      const name = text(payload.name);
      return {
        kind: "nomination-catalyst",
        data: {
          ...pair,
          catalyst: name ? { name, imageUrl: resolvePersonImage(text(payload.image_url)) } : null,
          descriptor: text(payload.descriptor),
        },
      };
    }
    case "generic":
      return {
        kind: "nomination-generic",
        data: { ...pair, headline: text(payload.headline) ?? "", body: text(payload.body) },
      };
  }
}

function campaignCard(kind: (typeof CAMPAIGN_KINDS)[number], ctx: NominationContext): CandidateData {
  const pair = pairOf(ctx);
  if (kind === "nomination-invitation") return { kind, data: pair };
  return { kind, data: { ...pair, votes: ctx.voteCount } };
}

/**
 * The cards for one moment (moment's own first), or for freeform (campaign
 * cards only) when `type` is null. No kind appears twice.
 */
export function momentCards(
  type: MomentType | null,
  payload: Record<string, unknown>,
  ctx: NominationContext,
): CandidateData[] {
  const cards: CandidateData[] = type ? [momentCard(type, payload, ctx)] : [];
  for (const kind of CAMPAIGN_KINDS) {
    if (!cards.some((c) => c.kind === kind)) cards.push(campaignCard(kind, ctx));
  }
  return cards;
}
