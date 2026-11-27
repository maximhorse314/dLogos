import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NominationWelcomeModal } from "../NominationWelcomeModal";
import { buildWelcome, type WelcomeInput, type WelcomeVariant } from "../welcomeLogic";

jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

const NOW = Date.parse("2026-09-28T12:00:00Z");

const input: WelcomeInput = {
  speakerName: "Demis Hassabis",
  speakerFirstName: "Demis",
  podcastName: "Dwarkesh Podcast",
  voteCount: 40,
  milestone: 45,
  questionsCount: 3,
  topicsCount: 6,
  askAvailable: true,
  activities: [],
  pageViews: 1200,
  inviter: null,
  nowMs: NOW,
};

function setup(over: Partial<WelcomeInput> = {}, variant?: WelcomeVariant) {
  const handlers = {
    onOpenChange: jest.fn(),
    onVote: jest.fn(),
    onAsk: jest.fn(),
    onVoice: jest.fn(),
    onShare: jest.fn(),
    onAction: jest.fn(),
  };
  const model = buildWelcome({ ...input, ...over });
  render(
    <NominationWelcomeModal
      open
      model={model}
      speakerName={input.speakerName}
      podcastName={input.podcastName}
      speakerImageUrl={null}
      podcastImageUrl={null}
      inviter={over.inviter ?? null}
      variant={variant}
      {...handlers}
    />,
  );
  return handlers;
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("NominationWelcomeModal", () => {
  it("names the pairing, the viewer's spot and the ways to make an impact, and nothing more", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Get Demis Hassabis on Dwarkesh Podcast" })).toBeInTheDocument();
    act(() => {
      jest.runAllTimers();
    });
    expect(screen.getByText("#41")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Here’s how you can make an impact" })).toBeInTheDocument();
    for (const title of ["Ask a thoughtful question", "Say why it matters", "Bring others in"]) {
      expect(screen.getByRole("button", { name: new RegExp(title) })).toBeInTheDocument();
    }
    // Cut in Brian's review: the stage line, the voters, the goal text, the question, the fine print.
    expect(screen.queryByText("Fans are asking for this conversation")).toBeNull();
    expect(screen.queryByText(/voted for this/)).toBeNull();
    expect(screen.queryByText(/more to 45|to go/)).toBeNull();
    expect(screen.queryByText("Most upvoted question")).toBeNull();
    expect(screen.queryByText("Free. One vote per person.")).toBeNull();
  });

  it("closes first, then runs the vote", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: /^Vote for Demis/ }));
    expect(h.onOpenChange).toHaveBeenCalledWith(false);
    expect(h.onAction).toHaveBeenCalledWith("vote");
    expect(h.onVote).not.toHaveBeenCalled();
    act(() => {
      jest.runAllTimers();
    });
    expect(h.onVote).toHaveBeenCalledTimes(1);
    // An act is not also a dismissal.
    expect(h.onAction).not.toHaveBeenCalledWith("dismiss");
  });

  it("votes from the small button in the spot tile too", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Vote now" }));
    expect(h.onAction).toHaveBeenCalledWith("vote");
    act(() => {
      jest.runAllTimers();
    });
    expect(h.onVote).toHaveBeenCalledTimes(1);
  });

  // Brian, 2026-09-29: the acts already carry the vote, so the footer holds only the way out.
  it("keeps no big button in the footer, only 'Look around first'", () => {
    setup();
    expect(document.querySelector("[data-welcome-vote]")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Vote for Demis/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Look around first" })).toBeInTheDocument();
  });

  it("fills the activity strip even with only a few chips", () => {
    const acts = ["a", "b", "c"].map((id, i) => ({
      id,
      type: "vote" as const,
      actor: { name: `Fan ${id}` },
      createdAt: new Date(NOW - (i + 1) * 3600_000).toISOString(),
    }));
    setup({ activities: acts as unknown as WelcomeInput["activities"] });
    const copies = document.querySelectorAll("[aria-label='Recent activity'] ul");
    expect(copies).toHaveLength(2);
    expect(copies[0].querySelectorAll("li").length).toBeGreaterThanOrEqual(8);
  });

  it("counts the X as a dismissal and 'Look around first' as a choice", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(h.onAction).toHaveBeenLastCalledWith("dismiss");
    h.onAction.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Look around first" }));
    expect(h.onAction).toHaveBeenCalledTimes(1);
    expect(h.onAction).toHaveBeenCalledWith("explore");
  });

  it("makes an empty nomination an invitation", () => {
    setup({ voteCount: 0, questionsCount: 0, topicsCount: 0, pageViews: 0 });
    act(() => {
      jest.runAllTimers();
    });
    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getByText("Your vote starts it. Then ask the question you want Demis asked and bring others in.")).toBeInTheDocument();
  });

  it("badges the nomination Trending or Rising by its votes, never with the last activity", () => {
    const stale = [
      {
        id: "old",
        type: "vote",
        actor: { name: "Fan", handle: "", avatar: "" },
        createdAt: new Date(NOW - 8 * 86_400_000).toISOString(),
      },
    ] as WelcomeInput["activities"];
    setup({ activities: stale });
    const trending = document.querySelector("[data-welcome-heat]");
    expect(trending?.getAttribute("data-welcome-heat")).toBe("trending");
    expect(trending?.textContent).toBe("Trending");
    expect(screen.queryByText(/Last activity/)).toBeNull();
  });

  it("shows a young nomination as Rising", () => {
    setup({ voteCount: 3 });
    expect(document.querySelector("[data-welcome-heat]")?.textContent).toBe("Rising");
  });

  it("shows an unvoted nomination as open, with no badge", () => {
    setup({ voteCount: 0 });
    expect(document.querySelector("[data-welcome-heat]")).toBeNull();
    expect(screen.getByText("Open nomination")).toBeInTheDocument();
  });

  it("leads with the person who shared the link", () => {
    setup({ inviter: { name: "Maya", avatarUrl: null } });
    expect(screen.getByText("Maya invited you")).toBeInTheDocument();
  });

  it("lets DJ the Zeitgeist present the same modal in the mascot design", () => {
    const h = setup({}, "mascot");
    expect(document.querySelector("[data-welcome-variant='mascot']")).not.toBeNull();
    expect(document.querySelector("[data-welcome-mascot]")).not.toBeNull();
    expect(screen.getByText("people want this one. Make it", { exact: false })).toBeInTheDocument();
    // His line stands alone: no name tag and no equalizer above it (Brian's second review).
    expect(screen.queryByText(/DJ the/)).toBeNull();
    // His deck holds two records, the guest's then the show's, and no waveforms (Brian's third review).
    const discs = Array.from(document.querySelectorAll("[data-welcome-disc]"));
    expect(discs.map((d) => d.getAttribute("data-welcome-disc"))).toEqual(["person", "show"]);
    expect(document.querySelector("[data-welcome-waveform]")).toBeNull();
    expect(screen.getByRole("heading", { name: "Get Demis Hassabis on Dwarkesh Podcast" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Vote for Demis/ }));
    act(() => {
      jest.runAllTimers();
    });
    expect(h.onVote).toHaveBeenCalledTimes(1);
  });

  it("draws no mascot in the classic design", () => {
    setup();
    expect(document.querySelector("[data-welcome-variant='classic']")).not.toBeNull();
    expect(document.querySelector("[data-welcome-mascot]")).toBeNull();
  });
});
