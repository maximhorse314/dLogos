import React from "react";
import { act, render } from "@testing-library/react";
import { announceVoteCast, announceVoteUncast, type NominationVoteCast } from "@/lib/nomination/voteCastEvent";
import { VOTE_GLOW_MS } from "@/hooks/useJustVoted";
import { BoardVoteGlow, keyForScope } from "../islands/BoardVoteGlow";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const cast = (over: Partial<NominationVoteCast> = {}): NominationVoteCast => ({
  podcastId: "pod-1",
  podcastName: "The Show",
  podcastSlug: "the-show",
  podcastImageUrl: null,
  nomineeSlug: "ada-lovelace",
  nomineeXHandle: "@ada",
  nomineeName: "Ada Lovelace",
  nomineeImageUrl: null,
  ...over,
});

function Board({ count = "12" }: { count?: string }) {
  return (
    <table>
      <tbody>
        <tr data-board-key="ada-lovelace">
          <td>
            <span data-board-votes>{count}</span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

beforeEach(() => {
  jest.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => jest.useRealTimers());

describe("keyForScope", () => {
  it("keys a podcast board by nominee, and only for its own show", () => {
    expect(keyForScope({ kind: "podcast", podcastId: "pod-1" }, cast())).toBe("ada-lovelace");
    expect(keyForScope({ kind: "podcast", podcastId: "pod-1" }, cast({ nomineeSlug: null }))).toBe("@ada");
    expect(keyForScope({ kind: "podcast", podcastId: "pod-2" }, cast())).toBeNull();
  });

  it("keys a speaker board by show, and only for its own person (slug or handle)", () => {
    const scope = { kind: "speaker" as const, nomineeSlug: "ada-lovelace", nomineeXHandle: "Ada" };
    expect(keyForScope(scope, cast())).toBe("pod-1");
    expect(keyForScope(scope, cast({ nomineeSlug: null }))).toBe("pod-1");
    expect(keyForScope(scope, cast({ nomineeSlug: "someone-else", nomineeXHandle: "@else" }))).toBeNull();
  });
});

describe("BoardVoteGlow", () => {
  it("steps the row's count up and glows it at once, then re-reads the board once the vote is written", () => {
    const { container } = render(
      <>
        <Board />
        <BoardVoteGlow scope={{ kind: "podcast", podcastId: "pod-1" }} />
      </>,
    );
    act(() => announceVoteCast(cast()));
    const row = container.querySelector("[data-board-key]") as HTMLElement;
    expect(row.querySelector("[data-board-votes]")?.textContent).toBe("13");
    expect(row).toHaveAttribute("data-vote-glow", "true");
    expect(row.className).toContain("motion-safe:animate-vote-glow");
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => {
      jest.advanceTimersByTime(VOTE_GLOW_MS + 10);
    });
    expect(row).not.toHaveAttribute("data-vote-glow");
  });

  it("shows a pending vote without re-reading, and takes it back when it is undone", () => {
    const { container } = render(
      <>
        <Board />
        <BoardVoteGlow scope={{ kind: "podcast", podcastId: "pod-1" }} />
      </>,
    );
    act(() => announceVoteCast({ ...cast(), pending: true }));
    const votes = container.querySelector("[data-board-votes]");
    expect(votes?.textContent).toBe("13");
    expect(refresh).not.toHaveBeenCalled();
    act(() => announceVoteUncast(cast()));
    expect(votes?.textContent).toBe("12");
  });

  it("leaves another show's board alone", () => {
    const { container } = render(
      <>
        <Board />
        <BoardVoteGlow scope={{ kind: "podcast", podcastId: "pod-2" }} />
      </>,
    );
    act(() => announceVoteCast(cast()));
    expect(container.querySelector("[data-board-votes]")?.textContent).toBe("12");
    expect(refresh).not.toHaveBeenCalled();
  });
});
