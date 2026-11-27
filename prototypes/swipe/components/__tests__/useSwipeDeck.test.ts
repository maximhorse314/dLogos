import { act, renderHook } from "@testing-library/react";
import { useSwipeDeck } from "../useSwipeDeck";
import type { SwipeRoom } from "../types";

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
    nomineeProfileId: null,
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

const deck = () => renderHook(() => useSwipeDeck(ROOMS));

describe("useSwipeDeck", () => {
  it("builds the order after mount, most votes first", () => {
    const { result } = deck();
    expect(result.current.ready).toBe(true);
    expect(result.current.current?.id).toBe("p:a");
    expect(result.current.upNext?.id).toBe("p:b");
  });

  it("a right swipe is a waiting vote with an estimated voter number", () => {
    const { result } = deck();
    let out: ReturnType<typeof result.current.decide> = null;
    act(() => {
      out = result.current.decide("right");
    });
    expect(out).toEqual({ room: ROOMS[0], newVote: true });
    expect(result.current.votes["p:a"]).toEqual({ status: "pending", voterNumber: 301, comment: "" });
    expect(result.current.current?.id).toBe("p:b");
  });

  it("a skip is remembered on this device, so the next visit starts somewhere new", () => {
    const first = deck();
    act(() => {
      first.result.current.decide("left");
    });
    first.unmount();
    const again = deck();
    expect(again.result.current.current?.id).toBe("p:b");
    expect(again.result.current.seq).toEqual(["p:b", "p:c", "p:a"]);
  });

  it("undo brings the card back and takes back a vote that had not gone out", () => {
    const { result } = deck();
    act(() => {
      result.current.decide("right");
    });
    act(() => {
      result.current.rewind();
    });
    expect(result.current.current?.id).toBe("p:a");
    expect(result.current.votes["p:a"]).toBeUndefined();
  });

  it("undo keeps a vote that was already sent", () => {
    const { result } = deck();
    act(() => {
      result.current.decide("right");
    });
    act(() => {
      result.current.patchVote("p:a", { status: "saved", voterNumber: 301 });
    });
    act(() => {
      result.current.rewind();
    });
    expect(result.current.current?.id).toBe("p:a");
    expect(result.current.votes["p:a"]?.status).toBe("saved");
  });

  it("swiping right again on a voted card moves on without a second vote", () => {
    const { result } = deck();
    act(() => {
      result.current.patchVote("p:a", { status: "saved", voterNumber: 301 });
    });
    let out: ReturnType<typeof result.current.decide> = null;
    act(() => {
      out = result.current.decide("right");
    });
    expect(out).toEqual({ room: ROOMS[0], newVote: false });
    expect(result.current.votes["p:a"]?.voterNumber).toBe(301);
  });

  it("prior votes leave the part of the deck not reached yet, and the card on screen reads as voted", () => {
    const { result } = deck();
    act(() => {
      result.current.applyPrior(["p:a", "p:c"]);
    });
    expect(result.current.seq).toEqual(["p:a", "p:b"]);
    expect(result.current.votes["p:a"]?.status).toBe("prior");
  });

  it("a vote back from an X or Google sign-in is waiting again, and its room leaves what is ahead", () => {
    const { result } = deck();
    act(() => {
      result.current.resumeVote("p:b");
    });
    expect(result.current.votes["p:b"]).toEqual({ status: "pending", voterNumber: 201, comment: "" });
    expect(result.current.seq).toEqual(["p:a", "p:c"]);
  });

  it("go round again forgets this device's skips", () => {
    const { result } = deck();
    act(() => {
      result.current.decide("left");
    });
    act(() => {
      result.current.restart();
    });
    expect(result.current.current?.id).toBe("p:a");
    expect(JSON.parse(window.localStorage.getItem("swipe:skipped") ?? "[]")).toEqual([]);
  });

  it("a shuffle brings its landing up now and keeps every card in the deck", () => {
    const { result } = deck();
    act(() => {
      result.current.decide("left");
    });
    act(() => {
      result.current.shuffleTo("p:c", () => 0.5);
    });
    expect(result.current.current?.id).toBe("p:c");
    expect(result.current.seq[0]).toBe("p:a");
    expect([...result.current.seq].sort()).toEqual(["p:a", "p:b", "p:c"]);
    expect(result.current.remaining.map((r) => r.id)).toContain("p:b");
  });

  it("a turn moves the top card to the back and records nothing: no undo step, no skip on this device", () => {
    const { result } = deck();
    let turned: ReturnType<typeof result.current.rotate> = null;
    act(() => {
      turned = result.current.rotate();
    });
    expect(turned).toMatchObject({ id: "p:a" });
    expect(result.current.current?.id).toBe("p:b");
    expect(result.current.seq).toEqual(["p:b", "p:c", "p:a"]);
    expect(result.current.canRewind).toBe(false);
    expect(window.localStorage.getItem("swipe:skipped")).toBeNull();
  });

  it("a turn taken back puts that card on top again", () => {
    const { result } = deck();
    act(() => {
      result.current.rotate();
    });
    act(() => {
      result.current.unrotate("p:a");
    });
    expect(result.current.seq).toEqual(["p:a", "p:b", "p:c"]);
    expect(result.current.current?.id).toBe("p:a");
  });

  it("the last card left does not turn", () => {
    const { result } = deck();
    act(() => {
      result.current.decide("left");
    });
    act(() => {
      result.current.decide("left");
    });
    let turned: ReturnType<typeof result.current.rotate> = null;
    act(() => {
      turned = result.current.rotate();
    });
    expect(turned).toBeNull();
    expect(result.current.current?.id).toBe("p:c");
  });

  it("runs out at the end", () => {
    const { result } = deck();
    for (let i = 0; i < ROOMS.length; i++) {
      act(() => {
        result.current.decide("left");
      });
    }
    expect(result.current.done).toBe(true);
    expect(result.current.current).toBeNull();
  });
});
