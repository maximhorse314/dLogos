import { NominationCard } from "@/components/nomination/card/NominationCard";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";
import type { ExploreNomination } from "./types";

/**
 * `ExploreNomination` → the shared nomination card.
 *
 * A pure adapter, and deliberately thin: the card's anatomy, its vote wiring,
 * its share bubble and its activity ticker all live in
 * components/nomination/card, so /explore, /speakers and the tag shelves cannot
 * drift from the landing or the fan dashboard the way six hand-written copies
 * of this markup had.
 *
 * The GRID and the RAILS render the same component at two scales. Before this
 * the rails carried no vote control and no money figures at all, so the same
 * nomination offered an action on one row of the page and none on the next.
 */
export function ExploreNominationCard({
  nomination,
  size = "grid",
  surface,
  voteSuffix,
  activityAsOf,
}: {
  nomination: ExploreNomination;
  size?: "grid" | "rail";
  /** PostHog `surface` for the share + card analytics. */
  surface: string;
  /**
   * Names the count's window where it is not all-time — the rising rail's rows
   * carry a 30-day count ("this month"), the shelves carry all-time counts (no
   * suffix). The same-looking number must never claim two different windows.
   */
  voteSuffix?: string;
  activityAsOf?: string;
}) {
  const n = nomination;
  return (
    <NominationCard
      size={size}
      surface={surface}
      guestName={n.guest}
      guestImage={n.guestImage}
      podcastName={n.podcast}
      podcastImage={n.podcastImage}
      href={n.href}
      podcastId={n.podcastId}
      xHandle={n.xHandle}
      nomineeProfileId={n.nomineeProfileId}
      votes={n.votes}
      pledgeTotalCents={n.pledgeTotalCents}
      boostTotalCents={n.boostTotalCents}
      // The rails say "12 votes" mid-sentence; the grid says "Votes" as a label.
      voteWord={size === "rail" ? "vote" : undefined}
      voteSuffix={voteSuffix}
      activity={n.activity}
      activityAsOf={activityAsOf}
      voteTarget={toSignatureTarget(n)}
    />
  );
}

/**
 * The engage quick-vote target, carrying EVERYTHING the card knows about the
 * pairing.
 *
 * The identity fields are not decoration. The nominate flow locks the pair —
 * skipping the picker and opening straight on the Comment step — only when BOTH
 * `identityToSpeaker` and `podcastObjectToShow`
 * (prototypes/nominate/components/liveData.ts) can adapt what they are handed.
 * The speaker adapter keys on `slug || x_handle` and needs a name; the show
 * adapter needs `slug` and `name`. A handle-only speaker therefore drops an
 * X-LESS NOMINEE (whose `x_handle` is the empty string) back into the full pair
 * picker, from a card that knew exactly who they were — so the slug and the
 * profile id travel too.
 *
 * Null when the show has no id: without one there is nothing to sign, and the
 * card sends the reader to the nomination page instead of offering a button
 * that quietly does nothing.
 */
export function toSignatureTarget(n: ExploreNomination): SignatureTarget | null {
  if (!n.podcastId) return null;
  const [first, ...rest] = n.guest.trim().split(/\s+/);
  return {
    speaker: {
      // `id` and `slug` are what let an X-less nominee lock the pair.
      ...(n.nomineeProfileId ? { id: n.nomineeProfileId } : {}),
      slug: n.nomineeSlug ?? undefined,
      x_handle: n.xHandle,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: n.guestImage || undefined,
    },
    podcast: {
      id: n.podcastId,
      slug: n.podcastSlug,
      name: n.podcast,
      image_url: n.podcastImage || undefined,
    } as SignatureTarget["podcast"],
  };
}
