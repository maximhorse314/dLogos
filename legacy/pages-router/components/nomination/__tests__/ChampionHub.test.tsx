import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChampionHubCard, ChampionHubModal, ChampionHubSection, type ChampionHubData } from "../ChampionHub";
import { NominationProgressBanner } from "../NominationProgressBanner";
import { lastSeenKey } from "../championHubLogic";
import type { ChampionActionInput } from "../championHubLogic";

const shareMock = jest.fn();
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: shareMock, copied: false, canNativeShare: false }),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

const input: ChampionActionInput = {
  hasVoted: false,
  hasComment: false,
  hasBoosted: false,
  boostAvailable: true,
  pledgeAvailable: false,
  cardsAvailable: true,
  questionsAvailable: true,
  highlightsAvailable: true,
};

function data(overrides: Partial<ChampionActionInput> = {}): ChampionHubData {
  return {
    podcast: { id: "pod-1", name: "The Show", slug: "the-show" } as ChampionHubData["podcast"],
    nomineeIdentifier: "ada-lovelace",
    nomineeSlug: "ada-lovelace",
    speakerName: "Ada Lovelace",
    speakerFirstName: "Ada",
    voteCount: 120,
    voterNumber: 0,
    votesSinceYou: 0,
    viewsFromShares: 0,
    nextMilestone: 250,
    votesToMilestone: 130,
    boostCents: 0,
    actionInput: { ...input, ...overrides },
  };
}

beforeEach(() => {
  shareMock.mockReset();
  window.localStorage.clear();
});

describe("ChampionHubCard", () => {
  it("counts what the fan has done and opens the hub", () => {
    const onOpen = jest.fn();
    render(<ChampionHubCard data={data({ hasVoted: true, hasBoosted: true })} onOpen={onOpen} />);
    expect(screen.getByText(/2 of 7 ways to help done/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Open Champion Hub/ }));
    expect(onOpen).toHaveBeenCalled();
  });

  it("copies the link through the share chokepoint", () => {
    render(<ChampionHubCard data={data()} onOpen={jest.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Copy your link/ }));
    expect(shareMock).toHaveBeenCalledWith("copy_link");
  });
});

describe("ChampionHubModal", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("closes first, then runs the act", () => {
    const onOpenChange = jest.fn();
    const onVoice = jest.fn();
    render(
      <ChampionHubModal
        open
        onOpenChange={onOpenChange}
        data={data({ hasVoted: true })}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Say why it matters/ }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onVoice).not.toHaveBeenCalled();
    act(() => {
      jest.runAllTimers();
    });
    expect(onVoice).toHaveBeenCalled();
  });

  it("renders a done vote as a statement, not a button, and never offers a follow", () => {
    render(
      <ChampionHubModal
        open
        onOpenChange={jest.fn()}
        data={data({ hasVoted: true })}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }}
      />,
    );
    expect(screen.queryByRole("button", { name: /Vote for Ada/ })).toBeNull();
    expect(screen.getByText("Voted")).toBeInTheDocument();
    expect(screen.queryByText(/Follow this nomination/)).toBeNull();
  });

  it("offers the fan's next step as the one call at the foot", () => {
    const onVote = jest.fn();
    const onVoice = jest.fn();
    const { rerender } = render(
      <ChampionHubModal open onOpenChange={jest.fn()} data={data()} handlers={{ onVote, onShare: jest.fn(), onVoice }} />,
    );
    expect(screen.getByRole("button", { name: "Vote now" })).toBeInTheDocument();
    rerender(
      <ChampionHubModal open onOpenChange={jest.fn()} data={data({ hasVoted: true })} handlers={{ onVote, onShare: jest.fn(), onVoice }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add your reason" }));
    act(() => {
      jest.runAllTimers();
    });
    expect(onVoice).toHaveBeenCalled();
  });

  it("shows pledging as coming soon, not as a button", () => {
    render(
      <ChampionHubModal
        open
        onOpenChange={jest.fn()}
        data={data()}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }}
      />,
    );
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pledge to a cause/ })).toBeNull();
    // 7 doable acts; the coming-soon pledge is not one of them.
    expect(screen.getByText("0 of 7 done")).toBeInTheDocument();
  });

  it("only promises referral credit when the fan has an invite code", () => {
    const { rerender } = render(
      <ChampionHubModal open onOpenChange={jest.fn()} data={data()} handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }} />,
    );
    expect(screen.queryByText(/count for you/)).toBeNull();
    rerender(
      <ChampionHubModal
        open
        onOpenChange={jest.fn()}
        data={{ ...data({ hasVoted: true }), inviteCode: "abc123" }}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }}
      />,
    );
    expect(screen.getByText("Votes from your link count for you.")).toBeInTheDocument();
  });

  it("shares to X and Reddit through the chokepoint", () => {
    render(
      <ChampionHubModal
        open
        onOpenChange={jest.fn()}
        data={data()}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share on X" }));
    fireEvent.click(screen.getByRole("button", { name: "Share on Reddit" }));
    expect(shareMock.mock.calls.map((c) => c[0])).toEqual(["x", "reddit"]);
  });
});

/** The headline mixes plain text and a gold span, so match on the whole paragraph. */
const headlineMatching = (re: RegExp) => (_: string, el: Element | null) =>
  el?.tagName === "P" && re.test(el.textContent ?? "") && !Array.from(el.children).some((c) => c.tagName === "P");

describe("NominationProgressBanner", () => {
  const base = {
    podcastId: "pod-1",
    nomineeKey: "ada-lovelace",
    speakerName: "Ada Lovelace",
    speakerFirstName: "Ada",
    podcastName: "The Show",
    voteCount: 120,
    voterNumber: 0,
    votesSinceYou: 0,
    votesToMilestone: 130,
    nextMilestone: 250,
    activities: [],
    onVote: jest.fn(),
    onVoice: jest.fn(),
    onShare: jest.fn(),
    onOpenHub: jest.fn(),
  };

  it("asks a fan who has not voted to vote", () => {
    const onVote = jest.fn();
    render(<NominationProgressBanner {...base} actionInput={input} onVote={onVote} />);
    expect(screen.getByText(headlineMatching(/120 people want Ada on The Show/))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Vote for Ada" }));
    expect(onVote).toHaveBeenCalled();
  });

  it("shows a voter their place, what they did, and the next step", () => {
    render(
      <NominationProgressBanner
        {...base}
        voterNumber={412}
        votesSinceYou={23}
        actionInput={{ ...input, hasVoted: true, hasComment: true }}
      />,
    );
    expect(screen.getByText(headlineMatching(/You're voter #412/))).toBeInTheDocument();
    expect(screen.getByText(/23 people have voted after you/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share your link" })).toBeInTheDocument();
    expect(screen.getByText("Said why")).toBeInTheDocument();
  });

  it("counts what happened since the fan last looked", () => {
    const now = Date.now();
    window.localStorage.setItem(
      lastSeenKey("pod-1", "ada-lovelace"),
      JSON.stringify({ previous: null, current: now - 2 * 86_400_000 }),
    );
    render(
      <NominationProgressBanner
        {...base}
        actionInput={input}
        activities={[
          { id: "a", type: "vote", actor: { name: "Maya", handle: "", avatar: "" }, createdAt: new Date(now - 3_600_000).toISOString() },
          { id: "b", type: "question", actor: { name: "Sam", handle: "", avatar: "" }, createdAt: new Date(now - 7_200_000).toISOString() },
          { id: "c", type: "vote", actor: { name: "Old", handle: "", avatar: "" }, createdAt: new Date(now - 5 * 86_400_000).toISOString() },
        ]}
      />,
    );
    expect(screen.getByText(/Since you last looked: 1 vote and 1 question/)).toBeInTheDocument();
  });

  it("opens the hub from More ways to help", () => {
    const onOpenHub = jest.fn();
    render(<NominationProgressBanner {...base} actionInput={input} onOpenHub={onOpenHub} />);
    fireEvent.click(screen.getByRole("button", { name: "More ways to help" }));
    expect(onOpenHub).toHaveBeenCalled();
  });
});

describe("ChampionHubSection", () => {
  it("runs an act straight away and counts only doable acts", () => {
    const onVoice = jest.fn();
    render(
      <ChampionHubSection
        data={data({ hasVoted: true, hasBoosted: true })}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice, onBoost: jest.fn() }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Say why it matters/ }));
    expect(onVoice).toHaveBeenCalled();
    // 7 doable acts (pledge is coming soon), 2 done.
    expect(screen.getByText("2 of 7 done")).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pledge to a cause/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Vote for Ada/ })).toBeNull();
  });

  it("keeps every act to one short sentence (Brian's review: compact, like the welcome)", () => {
    render(
      <ChampionHubSection
        data={{ ...data({ hasVoted: true }), inviteCode: "abc123" }}
        handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn(), onQuestion: jest.fn(), onHighlight: jest.fn(), onBoost: jest.fn(), onCard: jest.fn() }}
      />,
    );
    const lines = Array.from(document.querySelectorAll("[data-champion-why]")).map((el) => el.textContent ?? "");
    expect(lines).toHaveLength(8);
    for (const line of lines) {
      const words = line.split(/\s+/).filter(Boolean);
      expect(words.length).toBeGreaterThanOrEqual(6);
      expect(words.length).toBeLessThanOrEqual(8);
      expect(line.match(/[.!?]/g)).toEqual(["."]);
      expect(line).not.toMatch(/[!—–]/);
    }
    expect(screen.getByRole("heading", { name: "Help get Ada Lovelace on The Show" })).toBeInTheDocument();
  });

  it("shares through the chokepoint", () => {
    render(
      <ChampionHubSection data={data()} handlers={{ onVote: jest.fn(), onShare: jest.fn(), onVoice: jest.fn() }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Copy link/ }));
    fireEvent.click(screen.getByRole("button", { name: "Share on X" }));
    expect(shareMock.mock.calls.map((c) => c[0])).toEqual(["copy_link", "x"]);
  });
});
