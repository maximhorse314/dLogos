import { useCardShareLink } from "@/prototypes/nominate/components/useCardShareLink";
import type { DeckCard } from "./useSpinShareCard";
import type { SpinLanding } from "./types";

export { cardParam } from "@/prototypes/nominate/components/useCardShareLink";

/**
 * The card a fan picked, on the recipient's screen: Spin's binding of
 * `useCardShareLink` (the rally step uses the same hook). The link gets `?t=`
 * only once the card is in storage.
 * `live` is false for a pairing with no nomination page yet; then there is nothing to upload against.
 */
export function useSpinCardLink({ landing, card, baseUrl, live }: { landing: SpinLanding; card: DeckCard | null; baseUrl: string; live: boolean }): string {
  return useCardShareLink({
    cardKey: card?.key ?? null,
    dataUrl: card?.src,
    podcastSlug: landing.show.dlogosSlug,
    nomineeSlug: landing.speaker.dlogosSlug,
    baseUrl,
    live,
  });
}
