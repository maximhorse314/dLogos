// The card's share bubble routes through hooks/useShare, which transitively
// constructs a real Supabase client at module load — the same stub every other
// card suite uses (see components/explore-delphi/__tests__).
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), canNativeShare: false, copied: false }),
}));

// The board renders the SHARED nomination card now, which owns its own vote
// wiring — so this suite inherits the same three module-load stubs the other
// card suites carry: NominateModal (via useEngageQuickVote) and
// postNominationSignature both construct a real Supabase client on import, and
// useQuickVote would fire SWR against it.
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
import { render, screen, fireEvent } from "@testing-library/react";
import { CampaignBoard } from "../CampaignBoard";
import type { Campaign } from "../types";

/**
 * The board pages at 12 with a "Load more" (Ankit, round 3). A fan who backs
 * fifty nominations should not scroll past all of them to reach the rest of
 * the page.
 *
 * Rendered rather than unit-tested on a helper, because the thing that matters
 * is what a fan can actually see: a slice that renders 12 while the count badge
 * still reports the true total.
 */
const campaign = (n: number): Campaign => ({
  id: `pod-${n}:nom-${n}`,
  guestName: `Guest ${n}`,
  guestImageUrl: null,
  podcastName: `Show ${n}`,
  podcastImageUrl: "",
  href: `/podcasts/show-${n}/guests/guest-${n}`,
  votes: 100 + n,
  votesKnown: true,
  votedOn: null,
  steps: { voted: true, commented: false, topic: false, shared: false, boosted: false, pledged: false },
  stepsKnown: true,
});

describe("CampaignBoard paging", () => {
  const many = Array.from({ length: 27 }, (_, i) => campaign(i + 1));

  it("renders only the first page and offers to load the rest", () => {
    render(<CampaignBoard campaigns={many} />);
    expect(screen.getAllByText(/^Guest \d+$/)).toHaveLength(12);
    expect(screen.getByText(/Load 12 more/)).toBeInTheDocument();
  });

  it("the count badge reports the TRUE total, not the page", () => {
    render(<CampaignBoard campaigns={many} />);
    // The badge is the tally of what the fan backs; paging is a view concern
    // and must not make the number lie.
    expect(screen.getByText("27 nominations")).toBeInTheDocument();
  });

  it("loads a page at a time and stops offering when the list is exhausted", () => {
    render(<CampaignBoard campaigns={many} />);
    fireEvent.click(screen.getByText(/Load 12 more/));
    expect(screen.getAllByText(/^Guest \d+$/)).toHaveLength(24);

    // The last page is short, and the label says so rather than over-promising.
    fireEvent.click(screen.getByText(/Load 3 more/));
    expect(screen.getAllByText(/^Guest \d+$/)).toHaveLength(27);
    expect(screen.queryByText(/Load .* more/)).not.toBeInTheDocument();
  });

  it("shows no control at all when everything already fits", () => {
    render(<CampaignBoard campaigns={many.slice(0, 5)} />);
    expect(screen.getAllByText(/^Guest \d+$/)).toHaveLength(5);
    expect(screen.queryByText(/Load .* more/)).not.toBeInTheDocument();
  });
});
