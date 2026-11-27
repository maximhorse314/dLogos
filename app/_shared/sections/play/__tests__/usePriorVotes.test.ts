import { act, renderHook } from "@testing-library/react";
import { usePriorVotes } from "../swipe/usePriorVotes";
import { useSwipeDeck } from "../swipe/useSwipeDeck";
import type { SwipeRoom } from "@/lib/swipe/types";

jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userSignedIn: true, isLoaded: true }) }));

let answer: (statuses: Record<string, boolean>) => void = () => {};
jest.mock("../actions", () => ({
  loadPriorVotes: () =>
    new Promise((resolve) => {
      answer = (statuses) => resolve({ success: true, data: { statuses } });
    }),
}));

function room(id: string, votes: number): SwipeRoom {
  const [podcastId, nomineeSlug] = id.split(":");
  return {
    id,
    podcastId,
    podcastSlug: podcastId,
    show: podcastId,
    showImage: null,
    showImageRaw: null,
    guest: nomineeSlug,
    guestImage: null,
    guestImageRaw: null,
    nomineeSlug,
    nomineeProfileId: nomineeSlug,
    xHandle: nomineeSlug,
    votes,
    votes7d: 0,
    domains: [],
    href: `/podcasts/${podcastId}/guests/${nomineeSlug}`,
    fresh: false,
  };
}

const ROOMS = [room("p:a", 300), room("p:b", 200), room("p:c", 100)];

beforeEach(() => window.localStorage.clear());

function deckWithPriors(hold = false) {
  return renderHook(() => {
    const deck = useSwipeDeck(ROOMS);
    usePriorVotes(deck, () => hold);
    return deck;
  });
}

describe("usePriorVotes", () => {
  it("deals something new when the card on top was voted in an earlier visit", async () => {
    const { result } = deckWithPriors();
    await act(async () => answer({ "p:a": true }));
    expect(result.current.current?.id).toBe("p:b");
    expect(result.current.seq).toEqual(["p:b", "p:c"]);
  });

  it("applies a late answer to the deck as it is now, not as it was when asked", async () => {
    const { result } = deckWithPriors();
    act(() => {
      result.current.decide("left");
    });
    await act(async () => answer({ "p:a": true, "p:b": true }));
    expect(result.current.seq).toEqual(["p:a", "p:c"]);
    expect(result.current.current?.id).toBe("p:c");
  });

  it("leaves the card on top while the caller holds it", async () => {
    const { result } = deckWithPriors(true);
    await act(async () => answer({ "p:a": true }));
    expect(result.current.current?.id).toBe("p:a");
    expect(result.current.votes["p:a"]?.status).toBe("prior");
  });
});
