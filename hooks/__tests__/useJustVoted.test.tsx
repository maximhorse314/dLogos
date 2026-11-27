import { act, renderHook } from "@testing-library/react";
import { VOTE_GLOW_MS, countWithVote, useJustVoted } from "../useJustVoted";
import { announceVoteCast, announceVoteUncast, type NominationVoteCast } from "@/lib/nomination/voteCastEvent";

const cast = (podcastId: string): NominationVoteCast => ({
  podcastId,
  podcastName: "Lex Fridman Podcast",
  podcastSlug: "lex-fridman-podcast",
  podcastImageUrl: null,
  nomineeSlug: "joe-biden-3e1c2a",
  nomineeXHandle: "@joebiden",
  nomineeName: "Joe Biden",
  nomineeImageUrl: null,
});

describe("countWithVote", () => {
  it("adds the vote until the server's own count includes it", () => {
    expect(countWithVote(5, undefined)).toBe(5);
    expect(countWithVote(5, { base: 5, cast: cast("p") })).toBe(6);
    // The refetch caught up (or others voted too): the server's figure wins.
    expect(countWithVote(8, { base: 5, cast: cast("p") })).toBe(8);
    // A refetch that raced the vote cannot take it back.
    expect(countWithVote(4, { base: 5, cast: cast("p") })).toBe(6);
  });
});

describe("useJustVoted", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function setup() {
    const refresh = jest.fn();
    const hook = renderHook(() =>
      useJustVoted({
        keyOf: (c) => (c.podcastId === "mine" ? c.nomineeSlug : null),
        countOf: () => 4,
        refresh,
      })
    );
    return { ...hook, refresh };
  }

  it("ignores a vote for another board", () => {
    const { result, refresh } = setup();
    act(() => announceVoteCast(cast("elsewhere")));
    expect(result.current.voted).toEqual({});
    expect(result.current.glowKey).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("steps the row up, lights it for a moment, and refetches the board", () => {
    const { result, refresh } = setup();
    act(() => announceVoteCast(cast("mine")));
    expect(result.current.voted["joe-biden-3e1c2a"]).toEqual({ base: 4, cast: cast("mine") });
    expect(result.current.glowKey).toBe("joe-biden-3e1c2a");
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => {
      jest.advanceTimersByTime(VOTE_GLOW_MS);
    });
    expect(result.current.glowKey).toBeNull();
    // The count keeps the vote after the glow fades.
    expect(result.current.voted["joe-biden-3e1c2a"]).toBeDefined();
  });

  it("shows a pending vote at once, and its write refetches without lighting the row again", () => {
    const { result, refresh } = setup();
    act(() => announceVoteCast({ ...cast("mine"), pending: true }));
    expect(result.current.glowKey).toBe("joe-biden-3e1c2a");
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(VOTE_GLOW_MS);
    });
    act(() => announceVoteCast(cast("mine")));
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(result.current.glowKey).toBeNull();
    expect(result.current.voted["joe-biden-3e1c2a"].base).toBe(4);
  });

  it("takes a pending vote back off the board when it will not be written", () => {
    const { result } = setup();
    act(() => announceVoteCast({ ...cast("mine"), pending: true }));
    act(() => announceVoteUncast(cast("mine")));
    expect(result.current.voted).toEqual({});
    expect(result.current.glowKey).toBeNull();
  });
});
