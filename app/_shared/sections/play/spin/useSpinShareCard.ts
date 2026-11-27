import { useState } from "react";
import { buildShareImage } from "@/lib/share-templates/builders";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import type { CandidateData } from "@/lib/share-templates/shared/types";
import { shareImageEntry, type ShareImageKey, type ShareImageRequest } from "@/lib/share-templates/registry";
import { nominationFanPreviewFacts, nominationPreviewFacts } from "@/lib/share/previewFacts";
import type { ShareSlide, ShownSlide } from "@/app/_shared/share/ShareImageCarousel";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { withCardParam } from "@/lib/nominate/backerShare";
import { shareImageAction } from "@/app/_shared/share/shareImageActions";
import type { SpinLanding } from "@/lib/spin/types";

/**
 * Spin's and Swipe's share deck: every card a fan can post for one pairing, as slides of the one
 * share carousel. Each card is a stored registry image at its deterministic address (the
 * pairing's slugs; the fan's own comment card by the signed-in fan's profile slug), drawn on the
 * server when its slide is on screen and missing. The one exception is "Your comment" while the words
 * are the fan's own: a live preview drawn in the browser from the same template (the carousel's
 * `preview` slide), with its stored twin keyed by the signed-in fan's slug (signed out: none, the
 * plain link). Which cards are offered is decided from the
 * pairing's facts by the same availability gate the server and the Admin Hub use, so a card only
 * appears when what it states is real. Nothing is drawn in the browser.
 */

/** Which card in the deck. */
export type DeckCardId =
  | "yours"
  | "count"
  | "hype"
  | "rally"
  | "rally-poster"
  | "to-the-host"
  | "first-movers"
  | "next-rung"
  | "milestone"
  | "ask";

/** Each deck card is one registry entry (every one stored: a preview-only entry is never in a deck). */
const DECK_IMAGE: Record<DeckCardId, ShareImageKey> = {
  yours: "nomination.comment",
  ask: "nomination.invitation",
  count: "nomination.default",
  hype: "nomination.hype",
  rally: "nomination.rally",
  "rally-poster": "nomination.rally-poster",
  "to-the-host": "nomination.to-the-host",
  "first-movers": "nomination.first-movers",
  "next-rung": "nomination.next-rung",
  milestone: "nomination.milestone",
};

const LABELS: Record<DeckCardId, string> = {
  yours: "Your comment",
  count: "The count",
  hype: "Hype",
  rally: "Rally",
  "rally-poster": "Rally poster",
  "to-the-host": "To the host",
  "first-movers": "First movers",
  "next-rung": "Next rung",
  milestone: "Milestone",
  ask: "The ask",
};

export interface DeckInput {
  landing: SpinLanding;
  /** Real votes on the pairing, or null when it has none we know of (every counting card is then withheld). */
  votes: number | null;
  /** The fan's own why, once they wrote one. Leads the deck, drawn here as a live preview. */
  comment?: string;
  /** How the comment is signed on its preview. */
  commenter?: string;
  /** The signed-in fan's profile slug, or null (signed out: no comment card, the plain link). */
  fanSlug?: string | null;
}

/** The card's stored image, or null for a pairing with no nomination page (or a comment card without the fan's slug). */
function requestOf(landing: SpinLanding, image: ShareImageKey, fanSlug: string | null | undefined): ShareImageRequest | null {
  const podcast = landing.show.dlogosSlug;
  const person = landing.speaker.dlogosSlug;
  if (!podcast || !person) return null;
  const ref = { page: "nomination" as const, ids: { podcast, person } };
  if (shareImageEntry(image).scope !== "fan") return { ref, image };
  return fanSlug ? { ref, image, fan: fanSlug } : null;
}

/** The deck's cards, in the order offered: ids and their registry images. */
export function deckItems({ landing, votes, comment, commenter }: DeckInput): Array<{ id: DeckCardId; image: ShareImageKey; preview: CandidateData }> {
  const own = comment?.trim();
  const facts = nominationPreviewFacts({
    guestName: landing.speaker.name,
    guestImageUrl: landing.speaker.imageUrl,
    podcastName: landing.show.name,
    podcastImageUrl: landing.show.imageUrl,
    votes,
  });
  const fan = nominationFanPreviewFacts({ name: commenter?.trim() || "A fan", comment: own });
  const ids: DeckCardId[] = [];
  if (own) ids.push("yours");
  ids.push("ask");
  // At zero these misread ("0 votes so far"; "your audience named the guest" when nobody has), so they wait for
  // a first vote. First movers is the zero-vote card: "You could be vote 1".
  if (votes !== null && votes > 0) ids.push("count", "hype", "rally", "rally-poster", "to-the-host");
  ids.push("first-movers", "next-rung", "milestone");
  return ids
    .map((id) => ({ id, image: DECK_IMAGE[id], preview: buildShareImage(DECK_IMAGE[id], facts, fan) }))
    .filter((c) => candidateAvailability(c.preview).available);
}

/** The deck as the share carousel's slides. Empty for a pairing with no nomination page. */
export function spinDeckSlides(input: DeckInput): ShareSlide[] {
  const { landing } = input;
  const stem = `${landing.speaker.name}-on-${landing.show.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return deckItems(input).flatMap(({ id, image, preview }): ShareSlide[] => {
    const request = requestOf(landing, image, input.fanSlug) ?? undefined;
    const alt = `Share card (${LABELS[id].toLowerCase()}): ${landing.speaker.name} on ${landing.show.name}`;
    // The fan's own words are a live preview; every other card is its stored image.
    if (id === "yours") return [{ key: id, preview, request, alt, filename: `${stem}-${id}.jpg` }];
    return request ? [{ key: id, request, alt, filename: `${stem}-${id}.jpg` }] : [];
  });
}

/**
 * A deck on screen and its share link: the signed-in fan's slug comes from the hint-gated viewer
 * read (`useViewer`: no request at all for a signed-out fan), and the link carries the card on
 * screen (`?t=`) only once its image exists, else the plain link.
 */
export function useSpinDeck(input: Omit<DeckInput, "fanSlug">, baseUrl: string): { slides: ShareSlide[]; onShown: (shown: ShownSlide) => void; url: string } {
  const fanSlug = useViewer().viewer?.display.slug ?? null;
  const slides = spinDeckSlides({ ...input, fanSlug });
  const [shown, setShown] = useState<ShownSlide | null>(null);
  return { slides, onShown: setShown, url: withCardParam(baseUrl, shown?.ready ? shown.token : null) };
}

/**
 * Generate on selection: the deck's opening card, fire and forget, the moment a pairing lands (Spin) or
 * is approved (Swipe), so its image already exists when the fan opens the share screen.
 */
export function warmSpinShareCard(landing: SpinLanding, votes: number | null): void {
  const first = spinDeckSlides({ landing, votes })[0]?.request;
  if (first) void shareImageAction(first).catch(() => {});
}
