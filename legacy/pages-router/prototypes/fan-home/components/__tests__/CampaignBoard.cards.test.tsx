// Same module-load stubs every card suite carries: the shared NominationCard
// owns its own vote wiring, and useShare / NominateModal / postNominationSignature
// all construct a real Supabase client on import.
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), canNativeShare: false, copied: false }),
}));

jest.mock("@/components/nominate/NominateModal", () => ({
  __esModule: true,
  NominateModal: () => null,
}));

// The card owns the vote flow; this suite is about everything else on it. The
// hook is stubbed rather than its modal, because the modal now reaches
// NominateModal -> NominateFlow -> AuthenticationDialog -> useAuth, which builds
// a real Supabase client AT MODULE LOAD.
jest.mock("@/components/engage/useEngageQuickVote", () => ({
  useEngageQuickVote: () => ({ trigger: jest.fn(), openModal: jest.fn(), modal: null }),
}));

jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
}));

jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: () => ({ hasVoted: false, isLoading: false, mutate: jest.fn() }),
}));

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { CampaignBoard } from "../CampaignBoard";
import { TERMINAL_CTA_LABEL } from "../fanLogic";
import type { Campaign } from "../types";

/**
 * THE BOARD CARD'S HEIGHT LAW AND ITS HONESTY RULES, asserted on what a fan can
 * actually see rather than on a helper.
 *
 * Both halves of the redesign are here because both are invisible in a unit
 * test of the logic: a slot that disappears (the primary, the stat block) is
 * what made the rows bottom out at different heights, and a claim about work the
 * page cannot see (hollow dots on an unreadable history) is what made the old
 * tracker dishonest.
 */
const campaign = (over: Partial<Campaign> = {}): Campaign => ({
  id: "pod-1:nom-1",
  guestName: "Ada Lovelace",
  guestImageUrl: null,
  podcastName: "The Show",
  podcastImageUrl: "",
  href: "/podcasts/the-show/guests/ada",
  votes: 120,
  votesKnown: true,
  votedOn: null,
  steps: { voted: true, commented: false, topic: false, shared: false, boosted: false, pledged: false },
  stepsKnown: true,
  ...over,
});

const primaries = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("[data-card-primary]"));

describe("every board card carries exactly one primary", () => {
  it("names the next open step when the history is readable", () => {
    const { container } = render(<CampaignBoard campaigns={[campaign()]} />);
    expect(primaries(container)).toHaveLength(1);
    expect(screen.getByText("Say why it matters")).toBeInTheDocument();
  });

  it("offers a question — never nothing — when every step is done", () => {
    const done = campaign({
      steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: false },
    });
    const { container } = render(<CampaignBoard campaigns={[done]} />);
    expect(primaries(container)).toHaveLength(1);
    expect(screen.getByText(TERMINAL_CTA_LABEL)).toBeInTheDocument();
  });

  it("offers a question when the history is unreadable, and drops the old sentence", () => {
    const { container } = render(
      <CampaignBoard campaigns={[campaign({ stepsKnown: false })]} />,
    );
    expect(primaries(container)).toHaveLength(1);
    expect(screen.getByText(TERMINAL_CTA_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(/Open it to pick up/)).not.toBeInTheDocument();
  });

  it("holds for a whole board: one primary per card, no exceptions", () => {
    const many = [
      campaign({ id: "a" }),
      campaign({ id: "b", stepsKnown: false }),
      campaign({
        id: "c",
        steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: false },
      }),
      campaign({ id: "d", votesKnown: false, votes: 0 }),
    ];
    const { container } = render(<CampaignBoard campaigns={many} />);
    expect(primaries(container)).toHaveLength(many.length);
    expect(container.textContent).not.toContain("Open it to pick up");
  });
});

describe("the tracker states facts, never guesses", () => {
  it("draws dots and a caption against the VISIBLE ladder", () => {
    const { container } = render(<CampaignBoard campaigns={[campaign()]} />);
    const tracker = container.querySelector("[data-tracker='dots']")!;
    expect(tracker).toBeInTheDocument();
    // Five rungs, not six: pledging is off in this render, so a sixth dot would
    // be counting a step the deployment does not have.
    expect(tracker.querySelectorAll("[data-step]")).toHaveLength(5);
    expect(screen.getByText("1 of 5 done")).toBeInTheDocument();
  });

  it("says All N done rather than N of N", () => {
    const done = campaign({
      steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: false },
    });
    render(<CampaignBoard campaigns={[done]} />);
    expect(screen.getByText("All 5 done")).toBeInTheDocument();
  });

  it("counts six rungs only where the sixth exists", () => {
    render(<CampaignBoard campaigns={[campaign()]} pledgingUi />);
    expect(screen.getByText("1 of 6 done")).toBeInTheDocument();
  });

  /*
   * THE STEPSKNOWN INVARIANT. An unreadable history gets chips for what the
   * whole-history batch reads proved and NOTHING about the rest — never hollow
   * dots, which would assert "not done" about work the paginated feed simply
   * never reached.
   */
  it("shows chips for what is proven and no dots at all when history is unreadable", () => {
    const { container } = render(
      <CampaignBoard
        campaigns={[
          campaign({
            stepsKnown: false,
            steps: {
              voted: true,
              commented: false,
              topic: false,
              shared: false,
              boosted: true,
              pledged: false,
            },
          }),
        ]}
      />,
    );
    expect(container.querySelector("[data-tracker='chips']")).toBeInTheDocument();
    expect(container.querySelector("[data-tracker='dots']")).not.toBeInTheDocument();
    expect(screen.getByText("Voted")).toBeInTheDocument();
    expect(screen.getByText("Boosted")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bof 5 done\b/);
  });

  it("reserves the line, and claims nothing, when nothing is proven", () => {
    const { container } = render(
      <CampaignBoard
        campaigns={[
          campaign({
            stepsKnown: false,
            steps: {
              voted: false,
              commented: false,
              topic: false,
              shared: false,
              boosted: false,
              pledged: false,
            },
          }),
        ]}
      />,
    );
    const tracker = container.querySelector("[data-tracker='none']");
    expect(tracker).toBeInTheDocument();
    expect(tracker!.textContent).toBe("");
  });

  it("never chips a pledge where the pledging UI is off", () => {
    const proven = campaign({
      stepsKnown: false,
      steps: { voted: true, commented: false, topic: false, shared: false, boosted: false, pledged: true },
    });
    const { container } = render(<CampaignBoard campaigns={[proven]} />);
    expect(container.textContent).not.toContain("Pledged");
    expect(screen.getByText("Voted")).toBeInTheDocument();
  });
});

describe("the stat block never disappears and never prints a zero it was not given", () => {
  it("states a real count", () => {
    render(<CampaignBoard campaigns={[campaign({ votes: 120 })]} />);
    expect(screen.getByText("120")).toBeInTheDocument();
  });

  it("shimmers instead of stating 0 while the count is in flight", () => {
    const { container } = render(
      <CampaignBoard campaigns={[campaign({ votes: 0, votesKnown: false })]} />,
    );
    // The block is still there — losing it costs the card its hairline, its
    // numeral and its meta line, which is the height the row then has to smear.
    expect(container.querySelector("[data-stat-lead]")).toBeInTheDocument();
    expect(screen.getByText("Vote count loading")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});

describe("the table renders the same two decisions as the cards", () => {
  const table = (campaigns: Campaign[]) => {
    const view = render(<CampaignBoard campaigns={campaigns} />);
    fireEvent.click(view.getByRole("button", { name: "Table" }));
    return view;
  };

  it("uses the card's ladder for its next-action column", () => {
    const { container } = table([campaign()]);
    const rows = container.querySelectorAll("[data-row-primary]");
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toBe("Say why it matters");
  });

  it("offers a question rather than a dead-end View link when nothing is open", () => {
    const { container } = table([
      campaign({
        steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: false },
      }),
    ]);
    const row = container.querySelector("[data-row-primary]")!;
    expect(row.textContent).toBe(TERMINAL_CTA_LABEL);
  });

  it("renders the same chips for an unreadable history", () => {
    const { container } = table([campaign({ stepsKnown: false })]);
    expect(container.querySelector("[data-tracker='chips']")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Open it to pick up");
  });
});
