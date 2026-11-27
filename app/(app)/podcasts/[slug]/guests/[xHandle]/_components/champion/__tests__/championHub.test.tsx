import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { lastSeenKey, type ChampionActionInput } from "@/lib/nomination/championHubLogic";
import type { ChampionHubData } from "../../../_lib/championHub";
import { ChampionHubCard } from "../ChampionHubCard";
import { ChampionHubSection } from "../ChampionHubSection";
import { ProgressBanner } from "../../islands/ProgressBanner";
import ChampionHubDialog from "../../islands/dialogs/ChampionHubDialog";

/**
 * The App Router Champion Hub keeps the Pages component's contract
 * (`components/nomination/__tests__/ChampionHub.test.tsx`): the counts, the
 * compact one-line acts, pledging as coming soon, referral credit only with an
 * invite code, close-first-then-act. Here the section, the rail card and the
 * banner are server markup, so the tests check what each control carries (a flow
 * act is a link to the page's flow href; `data-share`, `data-dialog`, anchors)
 * rather than a handler.
 */

const shareMock = jest.fn();
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: shareMock, copied: false, canNativeShare: false }),
}));
const captureMock = jest.fn();
jest.mock("@/utils/analytics", () => ({ captureEvent: (...args: unknown[]) => captureMock(...args) }));
const pushMock = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock, refresh: jest.fn() }) }));
// A plain anchor that runs the caller's onClick and stays on the page (jsdom has no navigation).
jest.mock("next/link", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  return {
    __esModule: true,
    default: ({ href, prefetch: _prefetch, scroll: _scroll, onClick, ...rest }: Record<string, unknown> & { onClick?: (e: Event) => void }) =>
      createElement("a", { href, ...rest, onClick: (e: Event) => { onClick?.(e); e.preventDefault(); } }),
    useLinkStatus: () => ({ pending: false }),
  };
});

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

function data(overrides: Partial<ChampionActionInput> = {}, extra: Partial<ChampionHubData> = {}): ChampionHubData {
  return {
    podcast: { id: "pod-1", name: "The Show", slug: "the-show", image_url: null },
    nomineeIdentifier: "ada-lovelace",
    nomineeSlug: "ada-lovelace",
    speakerName: "Ada Lovelace",
    speakerFirstName: "Ada",
    speakerImageUrl: null,
    shareUrl: "https://dlogos.xyz/podcasts/the-show/guests/ada-lovelace",
    voteCount: 120,
    voterNumber: 0,
    votesSinceYou: 0,
    viewsFromShares: 0,
    nextMilestone: 250,
    votesToMilestone: 130,
    boostCents: 0,
    actionInput: { ...input, ...overrides },
    flowHrefs: FLOW_HREFS,
    ...extra,
  };
}

const FLOW_HREFS = {
  quick: "/nominate?e=quick",
  pledge: "/nominate?e=pledge",
  boost: "/nominate?e=boost",
  rally: "/nominate?e=rally",
  "next-step": "/nominate?e=next",
  voice: "/nominate?e=voice",
  record: "/nominate?e=record",
  write: "/nominate?e=write",
  voted: "/nominate?e=voted",
  "voter-rally": "/nominate?e=voter-rally",
};

beforeEach(() => {
  shareMock.mockReset();
  captureMock.mockReset();
  pushMock.mockReset();
  window.localStorage.clear();
});

describe("ChampionHubCard", () => {
  it("counts what the fan has done and opens the hub dialog", () => {
    render(<ChampionHubCard data={data({ hasVoted: true, hasBoosted: true })} />);
    expect(screen.getByText(/2 of 7 ways to help done/)).toBeInTheDocument();
    const open = screen.getByRole("button", { name: /Open Champion Hub/ });
    expect(open).toHaveAttribute("data-dialog", "champion-hub");
    expect(open).toHaveAttribute("data-surface", "rail_card");
    expect(JSON.parse(open.getAttribute("data-hub") ?? "{}").nomineeIdentifier).toBe("ada-lovelace");
  });

  it("copies the link through the share chokepoint", () => {
    render(<ChampionHubCard data={data()} />);
    const copy = screen.getByRole("button", { name: /Copy your link/ });
    expect(copy).toHaveAttribute("data-share", "copy_link");
    expect(JSON.parse(copy.getAttribute("data-share-spec") ?? "{}").surface).toBe("champion_hub");
  });
});

describe("ChampionHubSection", () => {
  it("points every act at the page's own control and counts only doable acts", () => {
    render(<ChampionHubSection data={data({ hasVoted: true, hasBoosted: true })} />);
    expect(screen.getByRole("link", { name: /Say why it matters/ })).toHaveAttribute("href", FLOW_HREFS.voice);
    expect(screen.getByRole("link", { name: /Ask a thoughtful question/ })).toHaveAttribute("href", "#shape");
    expect(screen.getByRole("link", { name: /Submit a post that backs this/ })).toHaveAttribute("href", "#voices");
    expect(screen.getByRole("link", { name: /Pick a share card/ })).toHaveAttribute("href", "#share");
    // 7 doable acts (pledge is coming soon), 2 done.
    expect(screen.getByText("2 of 7 done")).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Pledge to a cause/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /Vote for Ada/ })).toBeNull();
    expect(screen.getByRole("link", { name: /More options/ })).toHaveAttribute("href", FLOW_HREFS.rally);
  });

  it("opens the pledge flow from the pledge tile when the page takes pledges", () => {
    render(<ChampionHubSection data={data({ hasVoted: true, pledgeAvailable: true })} />);
    expect(screen.getByRole("link", { name: /Pledge to a cause/ })).toHaveAttribute("href", FLOW_HREFS.pledge);
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByText("1 of 8 done")).toBeInTheDocument();
  });

  it("keeps every act to one short sentence", () => {
    render(<ChampionHubSection data={data({ hasVoted: true }, { inviteCode: "abc123" })} />);
    const lines = Array.from(document.querySelectorAll("[data-champion-why]")).map((el) => el.textContent ?? "");
    expect(lines).toHaveLength(8);
    for (const line of lines) {
      const words = line.split(/\s+/).filter(Boolean);
      expect(words.length).toBeGreaterThanOrEqual(6);
      expect(words.length).toBeLessThanOrEqual(8);
      expect(line.match(/[.!?]/g)).toEqual(["."]);
    }
    expect(screen.getByRole("heading", { name: "Help get Ada Lovelace on The Show" })).toBeInTheDocument();
  });

  it("only promises referral credit when the fan has an invite code", () => {
    const { rerender } = render(<ChampionHubSection data={data()} />);
    expect(screen.queryByText(/count for you/)).toBeNull();
    rerender(<ChampionHubSection data={data({ hasVoted: true }, { inviteCode: "abc123" })} />);
    expect(screen.getByText("Votes from your link count for you.")).toBeInTheDocument();
  });

  it("shares through the chokepoint", () => {
    render(<ChampionHubSection data={data()} />);
    expect(screen.getByRole("button", { name: "Share on X" })).toHaveAttribute("data-share", "x");
    expect(screen.getByRole("button", { name: "Share on Reddit" })).toHaveAttribute("data-share", "reddit");
  });
});

describe("ChampionHubDialog", () => {
  const ctx = { flowHrefs: FLOW_HREFS } as unknown as Parameters<typeof ChampionHubDialog>[0]["ctx"];
  const open = (d: ChampionHubData, onClose = jest.fn()) =>
    render(<ChampionHubDialog data={{ hub: JSON.stringify(d), surface: "progress_banner" }} ctx={ctx} onClose={onClose} />);

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("records the entry point once", () => {
    open(data());
    expect(captureMock).toHaveBeenCalledWith("nominations_v1:champion_hub_open", { surface: "progress_banner", podcast_id: "pod-1" });
  });

  it("links a flow act into the flow and closes as it goes", () => {
    const onClose = jest.fn();
    open(data({ hasVoted: true }), onClose);
    const voice = screen.getByRole("link", { name: /Say why it matters/ });
    expect(voice).toHaveAttribute("href", FLOW_HREFS.voice);
    fireEvent.click(voice);
    act(() => {
      jest.runAllTimers();
    });
    expect(onClose).toHaveBeenCalled();
    // The link navigates; nothing pushes the route by hand.
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("renders a done vote as a statement, pledging as coming soon, and never offers a follow", () => {
    open(data({ hasVoted: true }));
    expect(screen.queryByRole("link", { name: /Vote for Ada/ })).toBeNull();
    expect(screen.getByText("Voted")).toBeInTheDocument();
    expect(screen.getByText("Coming soon")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Pledge to a cause/ })).toBeNull();
    expect(screen.queryByText(/Follow this nomination/)).toBeNull();
    expect(screen.getByText("1 of 7 done")).toBeInTheDocument();
  });

  it("opens the pledge flow from the pledge tile when the page takes pledges", () => {
    open(data({ hasVoted: true, pledgeAvailable: true }));
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByText("1 of 8 done")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Pledge to a cause/ })).toHaveAttribute("href", FLOW_HREFS.pledge);
  });

  it("wears the welcome's classic layout: the pair, the numbers, the title", () => {
    open(data({ hasVoted: true }, { voterNumber: 42 }));
    expect(document.querySelector("[data-welcome-mark=person]")).not.toBeNull();
    expect(document.querySelector("[data-welcome-mark=show]")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Help get Ada Lovelace on The Show" })).toBeInTheDocument();
    expect(document.querySelector("[data-champion-stat=votes]")).toHaveTextContent("120");
    expect(document.querySelector("[data-champion-stat=goal]")).toHaveTextContent("250");
    expect(document.querySelector("[data-champion-stat=spot]")).toHaveTextContent("#42");
  });

  it("offers the fan's next step as the one call at the foot", () => {
    const { unmount } = open(data());
    const vote = screen.getByRole("link", { name: "Vote now" });
    expect(vote).toHaveAttribute("data-champion-next", "vote");
    expect(vote).toHaveAttribute("href", FLOW_HREFS.quick);
    unmount();
    open(data({ hasVoted: true }));
    expect(screen.getByRole("link", { name: "Add your reason" })).toHaveAttribute("href", FLOW_HREFS.voice);
  });

  it("shares to X and Reddit through the chokepoint", () => {
    open(data());
    fireEvent.click(screen.getByRole("button", { name: "Share on X" }));
    fireEvent.click(screen.getByRole("button", { name: "Share on Reddit" }));
    expect(shareMock.mock.calls.map((c) => c[0])).toEqual(["x", "reddit"]);
  });
});

/** The headline mixes plain text and a gold span, so match on the whole paragraph. */
const headlineMatching = (re: RegExp) => (_: string, el: Element | null) =>
  el?.tagName === "P" && re.test(el.textContent ?? "") && !Array.from(el.children).some((c) => c.tagName === "P");

describe("ProgressBanner", () => {
  it("asks a fan who has not voted to vote", () => {
    render(<ProgressBanner data={data()} activities={[]} localVoteKeys={[]} />);
    expect(screen.getByText(headlineMatching(/120 people want Ada on The Show/))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vote for Ada" })).toHaveAttribute("href", FLOW_HREFS.quick);
  });

  it("shows a voter their place, what they did, and the next step", () => {
    render(
      <ProgressBanner
        data={data({ hasVoted: true, hasComment: true }, { voterNumber: 412, votesSinceYou: 23 })}
        activities={[]}
        localVoteKeys={[]}
      />,
    );
    expect(screen.getByText(headlineMatching(/You're voter #412/))).toBeInTheDocument();
    expect(screen.getByText(/23 people have voted after you/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Share your link" })).toHaveAttribute("href", FLOW_HREFS.rally);
    expect(screen.getByText("Said why")).toBeInTheDocument();
  });

  it("counts a vote this browser holds", () => {
    window.localStorage.setItem("nomination_signature_pod-1_ada", JSON.stringify({ id: "s1", signature_number: 7 }));
    render(<ProgressBanner data={data()} activities={[]} localVoteKeys={["nomination_signature_pod-1_ada"]} />);
    expect(screen.getByText(headlineMatching(/You're voter #7/))).toBeInTheDocument();
  });

  it("counts what happened since the fan last looked", () => {
    const now = Date.now();
    window.localStorage.setItem(lastSeenKey("pod-1", "ada-lovelace"), JSON.stringify({ previous: null, current: now - 2 * 86_400_000 }));
    render(
      <ProgressBanner
        data={data()}
        localVoteKeys={[]}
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
    render(<ProgressBanner data={data()} activities={[]} localVoteKeys={[]} />);
    const more = screen.getByRole("button", { name: "More ways to help" });
    expect(more).toHaveAttribute("data-dialog", "champion-hub");
    expect(more).toHaveAttribute("data-surface", "progress_banner");
  });
});
