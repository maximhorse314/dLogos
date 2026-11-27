// The adapter module is pure, but the card module it is imported alongside
// pulls NominateModal in at load, which constructs a real Supabase client —
// the same stub every other card suite carries.
jest.mock("@/components/nominate/NominateModal", () => ({
  __esModule: true,
  NominateModal: () => null,
}));

jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
}));

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: () => ({ hasVoted: false, isLoading: false, mutate: jest.fn() }),
}));

jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), canNativeShare: false, copied: false }),
}));

import {
  identityToSpeaker,
  podcastObjectToShow,
} from "@/prototypes/nominate/components/liveData";
import { toSignatureTarget } from "@/components/explore-delphi/ExploreNominationCard";
import type { ExploreNomination } from "@/components/explore-delphi/types";

/**
 * THE VOTE TARGET MUST LOCK THE PAIR.
 *
 * `useEngageQuickVote().trigger(target)` opens the nominate flow, and that flow
 * skips the pair picker and lands straight on Comment only when BOTH adapters
 * can adapt what the card handed them: `identityToSpeaker` keys on
 * `slug || x_handle` and needs a name; `podcastObjectToShow` needs `slug` and
 * `name`. Either returning null sends the fan back to a picker to re-choose the
 * two people the card already had on screen.
 *
 * This is pinned here rather than looked at because the failure is silent and
 * one-sided: it only shows for an X-LESS nominee, whose `x_handle` is the empty
 * string, and every card in a normal test fixture has a handle.
 */
const base: ExploreNomination = {
  id: "pod-1:ada-lovelace",
  podcastId: "10000000-0000-4000-8000-000000000001",
  guest: "Ada Lovelace",
  guestImage: null,
  xHandle: "ada",
  nomineeSlug: "ada-lovelace-9f21",
  nomineeProfileId: "20000000-0000-4000-8000-000000000002",
  podcast: "The Analytical Engine",
  podcastSlug: "the-analytical-engine",
  podcastImage: null,
  votes: 42,
  votes7d: 3,
  tags: [],
  domains: [],
  href: "/podcasts/the-analytical-engine/guests/ada-lovelace-9f21",
};

const adapts = (n: ExploreNomination) => {
  const target = toSignatureTarget(n);
  if (!target) return { target: null, speaker: null, show: null };
  return {
    target,
    speaker: identityToSpeaker(target.speaker as never),
    show: podcastObjectToShow(target.podcast as never),
  };
};

describe("toSignatureTarget — does the flow lock the pair?", () => {
  it("carries everything the card knows: id, slug, handle, name, images", () => {
    const target = toSignatureTarget(base)!;
    expect(target.speaker).toEqual(
      expect.objectContaining({
        id: base.nomineeProfileId,
        slug: base.nomineeSlug,
        x_handle: "ada",
        first_name: "Ada",
        last_name: "Lovelace",
      }),
    );
    expect(target.podcast).toEqual(
      expect.objectContaining({
        id: base.podcastId,
        slug: "the-analytical-engine",
        name: "The Analytical Engine",
      }),
    );
  });

  it("adapts to a locked pair — both sides non-null", () => {
    const { speaker, show } = adapts(base);
    expect(speaker).not.toBeNull();
    expect(show).not.toBeNull();
    expect(speaker!.key).toBe(base.nomineeSlug);
    expect(speaker!.profileId).toBe(base.nomineeProfileId);
    expect(show!.key).toBe("the-analytical-engine");
  });

  /*
   * THE CASE THE OLD HANDLE-ONLY TARGET LOST. An X-less nominee has no handle
   * at all, so a target carrying only `x_handle` gives the speaker adapter
   * nothing to key on and the fan is asked to pick a person the card already
   * named.
   */
  it("still locks an X-LESS nominee, on the slug alone", () => {
    const { speaker, show } = adapts({ ...base, xHandle: "" });
    expect(speaker).not.toBeNull();
    expect(speaker!.key).toBe(base.nomineeSlug);
    // …and it locks with NO handle at all, which is the whole point.
    expect(speaker!.handle).toBeFalsy();
    expect(show).not.toBeNull();
  });

  it("still locks a legacy row that has a handle but no slug", () => {
    const { speaker, show } = adapts({ ...base, nomineeSlug: null, nomineeProfileId: null });
    expect(speaker).not.toBeNull();
    expect(speaker!.key).toBe("ada");
    expect(show).not.toBeNull();
  });

  it("refuses a target at all when the show has no id, rather than half-locking", () => {
    expect(toSignatureTarget({ ...base, podcastId: "" })).toBeNull();
  });
});
