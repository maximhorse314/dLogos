import type { RankedNomination } from "@/services/discovery";

/**
 * A nomination card in the "next nominations" decks (the dashboard's "Suggested for you", the
 * onboarding "aha" deck, the ⌘K empty state's trending row): the shape those cards render,
 * projected from `services/discovery`'s `RankedNomination`. Type-only for client components.
 */

export interface DeckNominee {
  id: string;
  slug: string | null;
  /** Canonical `@handle`, or null for an X-less nominee. */
  x_handle: string | null;
  /** The display name (the ranking carries one name, not its parts). */
  first_name: string | null;
  last_name: string | null;
  image_url: string | null;
  bio: string | null;
}

export interface DeckPodcast {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
}

export interface HottestNomination {
  nominee_profile_id: string;
  x_handle: string | null;
  signatures_count: number;
  signatures_count_period: number;
  votes_count: number;
  votes_count_period: number;
  first_signed_at: string;
  latest_signed_at: string;
  top_podcast_id: string;
  nominee?: DeckNominee;
  podcast?: DeckPodcast;
}

export function toDeckNomination(n: RankedNomination): HottestNomination {
  const handle = n.nominee.xHandle ? `@${n.nominee.xHandle}` : null;
  return {
    nominee_profile_id: n.nominee.id,
    x_handle: handle,
    signatures_count: n.votes,
    signatures_count_period: n.recentVotes,
    votes_count: n.votes,
    votes_count_period: n.recentVotes,
    first_signed_at: n.firstVoteAt ?? "",
    latest_signed_at: n.lastVoteAt ?? "",
    top_podcast_id: n.podcast.id,
    nominee: { id: n.nominee.id, slug: n.nominee.slug, x_handle: handle, first_name: n.nominee.name, last_name: null, image_url: n.nominee.imageUrl, bio: null },
    podcast: { id: n.podcast.id, name: n.podcast.name, slug: n.podcast.slug, image_url: n.podcast.imageUrl },
  };
}
