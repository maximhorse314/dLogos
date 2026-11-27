import type { PodcastNomination } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";
import type { SignatureTarget } from "@/lib/nomination/postNominationSignature";

/**
 * The vote target a nomination LEADERBOARD row hands to the engage flow.
 *
 * Two boards ask the same question of the same pairing from opposite ends — the
 * podcast page varies the nominee, the speaker page varies the show — and both
 * were building this shape inline. One definition, because the shape now has a
 * requirement that is invisible if you only read the old code:
 *
 * THE PAIR HAS TO LOCK. `useEngageQuickVote` opens the nominate flow's quick
 * entry, whose pair is the row the fan pressed. `resolveEntry` degrades it to the
 * full journey — the pair PICKER — when either side fails adaptation, and the
 * adapters are strict about which fields do that (see
 * `prototypes/nominate/components/liveData.ts`):
 *
 * - a show needs a non-empty `slug` AND a non-empty `name` (`podcastToShow`);
 *   `id` is what the vote is actually posted against, and `image_url` is the
 *   socket's artwork.
 * - a speaker needs a `slug` or an `x_handle`, and a name to render
 *   (`kolToSpeaker`); `id` carries the profile through to the money path.
 *
 * So a `{ id }`-only podcast — which is what the speaker board used to fall back
 * to — sends a fan who pressed one show's Vote button to a picker asking which
 * show they meant. That is the failure this module exists to make hard.
 */

/**
 * The speaker page's board: one speaker, many shows.
 *
 * The id comes from `podcast_id` rather than from the embedded row, deliberately.
 * It is the same value, but it is also the id the row's own vote key and
 * `NominationRowVoteButton` use, and one source means the just-voted latch cannot
 * fail to match the target the flow hands back.
 *
 * When the API answered without `include_podcast` there is no slug and no name to
 * give, and this returns them empty rather than inventing them: the entry then
 * degrades to the journey, which is the honest outcome for a row that is already
 * rendering "Unnamed Podcast" with a dead link.
 */
export function speakerBoardVoteTarget(
  profile: UserIdentity,
  nomination: PodcastNomination
): SignatureTarget {
  return {
    speaker: profile,
    podcast: {
      id: nomination.podcast_id,
      slug: nomination.podcast?.slug ?? "",
      name: nomination.podcast?.name ?? "",
      image_url: nomination.podcast?.image_url,
    } as SignatureTarget["podcast"],
  };
}

/** One row of the podcast page's board, as the flow's own identity shape. */
export interface LeaderboardNominee {
  name: string;
  xHandle: string;
  slug?: string | null;
  profileId?: string | null;
  image?: string | null;
}

/** The show the podcast page's board belongs to. */
export interface LeaderboardPodcast {
  id: string;
  slug: string;
  name?: string;
  imageUrl?: string | null;
}

/**
 * The podcast page's board: one show, many nominees.
 *
 * `name` is optional on that component's props (its prototype call site passes
 * none), and an empty one does not lock. It is passed through as it arrives
 * rather than synthesised from the slug: a slug carries a random suffix
 * ("dwarkesh-podcast-9e1ec162"), so titling the socket from one would put a
 * string no show is called in front of the fan.
 */
export function podcastBoardVoteTarget(
  nominee: LeaderboardNominee,
  podcast: LeaderboardPodcast
): SignatureTarget {
  const [first, ...rest] = nominee.name.trim().split(/\s+/);
  const bareHandle = nominee.xHandle.replace(/^@/, "").toLowerCase();
  return {
    speaker: {
      id: nominee.profileId ?? undefined,
      slug: nominee.slug ?? undefined,
      x_handle: bareHandle || undefined,
      first_name: first,
      last_name: rest.join(" ") || undefined,
      image_url: nominee.image || undefined,
    },
    podcast: {
      id: podcast.id,
      slug: podcast.slug,
      name: podcast.name ?? "",
      image_url: podcast.imageUrl ?? undefined,
    } as SignatureTarget["podcast"],
  };
}
