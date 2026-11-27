import {
  podcastBoardVoteTarget,
  speakerBoardVoteTarget,
} from "../leaderboardVoteTarget";
import {
  identityToSpeaker,
  podcastObjectToShow,
} from "@/prototypes/nominate/components/liveData";
import { resolveEntry } from "@/prototypes/nominate/components/logic";
import type { PodcastNomination } from "@/interfaces/podcast";
import type { UserIdentity } from "@/interfaces/petition";

/**
 * WHAT A LEADERBOARD ROW'S VOTE BUTTON ACTUALLY OWES THE FLOW.
 *
 * Both boards open the nominate flow's quick entry, whose pair is the row the fan
 * pressed. `resolveEntry` degrades that entry to the full journey — the pair
 * PICKER — when either side fails adaptation, and nothing about a target's TYPE
 * says which fields do that: a `{ id }`-only podcast typechecks perfectly and
 * sends the fan to a picker asking which show they meant.
 *
 * So these assertions run the real adapters the flow runs, and the real
 * `resolveEntry`, rather than checking that fields are present.
 */

const profile = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "michael-saylor",
  x_handle: "@saylor",
  first_name: "Michael",
  last_name: "Saylor",
  image_url: "https://pbs.twimg.com/profile_images/saylor.jpg",
} as unknown as UserIdentity;

const nomination = (over: Partial<PodcastNomination> = {}): PodcastNomination =>
  ({
    podcast_id: "00000000-0000-4000-8000-000000000001",
    x_handle: "@saylor",
    status: "open",
    votes_count: 1032,
    podcast: {
      id: "00000000-0000-4000-8000-000000000001",
      name: "The Joe Rogan Experience",
      slug: "the-joe-rogan-experience-bb3a12f5",
      image_url: "https://megaphone.imgix.net/jre.jpg",
    },
    ...over,
  }) as PodcastNomination;

/** Does this target lock, i.e. does the fan get the comment step and not a picker? */
function locks(target: { speaker: UserIdentity; podcast: { id: string } }) {
  const speaker = identityToSpeaker(target.speaker);
  const show = podcastObjectToShow(target.podcast as Parameters<typeof podcastObjectToShow>[0]);
  return {
    speaker,
    show,
    entry: resolveEntry({ kind: "quick" }, speaker, show),
  };
}

describe("the speaker page's board (one speaker, many shows)", () => {
  it("adapts to a locked pair, so the row's Vote opens on Comment", () => {
    const { speaker, show, entry } = locks(speakerBoardVoteTarget(profile, nomination()));
    expect(speaker).not.toBeNull();
    expect(show).not.toBeNull();
    expect(entry).toEqual({ kind: "quick" });
    expect(show!.name).toBe("The Joe Rogan Experience");
    // The socket's artwork survives the trip.
    expect(show!.imageUrl).toBeTruthy();
  });

  /*
   * The id is taken from `podcast_id`, not from the embedded row. Same value, but it
   * is also the id the row's vote key and `NominationRowVoteButton` use, and one
   * source is what stops the just-voted latch failing to match the target the flow
   * hands back.
   */
  it("keys the podcast on the row's own podcast_id", () => {
    const target = speakerBoardVoteTarget(
      profile,
      // A row whose embed disagrees with the column it was grouped by.
      nomination({ podcast: { id: "wrong-id", name: "JRE", slug: "jre" } } as Partial<PodcastNomination>)
    );
    expect(target.podcast.id).toBe("00000000-0000-4000-8000-000000000001");
  });

  /*
   * THE REGRESSION THIS FIXES. The old builder fell back to `{ id: podcast_id }`,
   * which typechecks and does not lock. Pinned as the degrade it is: a row with no
   * embedded podcast has no slug and no name to give, so the honest outcome is the
   * journey rather than a comment box about half a pairing.
   */
  it("degrades rather than pretending, when the row carries no podcast", () => {
    const { show, entry } = locks(
      speakerBoardVoteTarget(profile, nomination({ podcast: undefined }))
    );
    expect(show).toBeNull();
    expect(entry).toEqual({ kind: "nominate" });
  });

  it("locks for an X-less speaker, who has a slug and no handle", () => {
    const xLess = { ...profile, x_handle: undefined } as unknown as UserIdentity;
    const { speaker, entry } = locks(speakerBoardVoteTarget(xLess, nomination()));
    expect(speaker).not.toBeNull();
    expect(entry).toEqual({ kind: "quick" });
  });
});

describe("the podcast page's board (one show, many nominees)", () => {
  const nominee = {
    name: "Demis Hassabis",
    xHandle: "@demishassabis",
    slug: "demis-hassabis",
    profileId: "22222222-2222-4222-8222-222222222222",
    image: "https://pbs.twimg.com/profile_images/demis.jpg",
  };
  const podcast = {
    id: "00000000-0000-4000-8000-000000000002",
    slug: "dwarkesh-podcast-9e1ec162",
    name: "Dwarkesh Podcast",
    imageUrl: "https://megaphone.imgix.net/dwarkesh.jpg",
  };

  it("adapts to a locked pair, so the row's Vote opens on Comment", () => {
    const { speaker, show, entry } = locks(podcastBoardVoteTarget(nominee, podcast));
    expect(speaker).not.toBeNull();
    expect(show).not.toBeNull();
    expect(entry).toEqual({ kind: "quick" });
    expect(speaker!.name).toBe("Demis Hassabis");
    expect(show!.imageUrl).toBeTruthy();
  });

  /* The profile id carries through: the money path is keyed on it. */
  it("threads the nominee's profile id", () => {
    const { speaker } = locks(podcastBoardVoteTarget(nominee, podcast));
    expect(speaker!.profileId).toBe("22222222-2222-4222-8222-222222222222");
  });

  it("locks for an X-less nominee, who has a slug and no handle", () => {
    const { speaker, entry } = locks(
      podcastBoardVoteTarget({ ...nominee, xHandle: "" }, podcast)
    );
    expect(speaker).not.toBeNull();
    expect(speaker!.handle).toBeNull();
    expect(entry).toEqual({ kind: "quick" });
  });

  /*
   * `podcastName` is optional on the component's props (its prototype call site
   * passes none), and an empty name does not adapt. Pinned so the cost of omitting
   * it is stated rather than discovered: the live page passes it.
   */
  it("does not lock without the show's name, and never invents one from the slug", () => {
    const target = podcastBoardVoteTarget(nominee, { ...podcast, name: undefined });
    expect(target.podcast.name).toBe("");
    expect(locks(target).show).toBeNull();
    expect(locks(target).entry).toEqual({ kind: "nominate" });
  });
});
