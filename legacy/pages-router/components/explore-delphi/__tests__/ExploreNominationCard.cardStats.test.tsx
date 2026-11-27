// The nomination card's stat area, on a real card (P6a U2, redesigned).
//
// This suite exists because the failures it guards are INVISIBLE in a
// screenshot of the current build: with saving off and zero pledges in
// existence, a correct card and a card that has quietly lost its money figures
// look identical, and a meta line that has quietly lost its reserved height
// looks fine until a money card sits next to a vote-only one.
//
// Restated onto the shared card (components/nomination/card): the assertions
// are the same claims about the same behaviour, with the numeral class name
// following the card's move rather than the code being bent back to the old one.
const mockUseQuickVote = jest.fn();
jest.mock("@/hooks/useQuickVote", () => ({
  useQuickVote: (...args: unknown[]) => mockUseQuickVote(...args),
}));

jest.mock("@/components/nominate/NominateModal", () => ({
  __esModule: true,
  NominateModal: () => null,
}));

jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));

jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), canNativeShare: false, copied: false }),
}));

jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
}));

import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ExploreNominationCard } from "@/components/explore-delphi/ExploreNominationCard";
import type { ExploreNomination } from "@/components/explore-delphi/types";

const base: ExploreNomination = {
  id: "pod-1:ada-lovelace",
  podcastId: "pod-1",
  guest: "Ada Lovelace",
  guestImage: null,
  xHandle: "ada",
  podcast: "The Analytical Engine",
  podcastSlug: "the-analytical-engine",
  podcastImage: null,
  votes: 42,
  votes7d: 3,
  tags: [],
  domains: [],
  href: "/podcasts/the-analytical-engine/guests/ada-lovelace",
};

// The contributor hovers read fetch through TanStack, so the card needs a client.
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderCard(nomination: ExploreNomination, size: "grid" | "rail" = "grid") {
  return render(
    <QueryClientProvider client={queryClient}>
      <ExploreNominationCard nomination={nomination} surface="explore" size={size} />
    </QueryClientProvider>
  );
}

const lead = (c: HTMLElement) => c.querySelector("[data-stat-lead]");
const meta = (c: HTMLElement) => c.querySelector("[data-stat-meta]");

describe("nomination card stat area", () => {
  beforeEach(() => {
    mockUseQuickVote.mockReturnValue({ hasVoted: false, isLoading: false, mutate: jest.fn() });
  });

  /*
   * THE PILL IS GONE FROM CARDS. Its two figures ARE the card's two rows now;
   * carrying it as well made a money card three visual grammars tall next to
   * the vote-only card beside it. It stays on the leaderboard ROWS, which this
   * suite says nothing about.
   */
  it("never renders the money badges, with or without money", () => {
    const { container: plain } = renderCard(base);
    expect(plain.querySelector("[data-money-badges]")).toBeNull();

    const { container: rich } = renderCard({
      ...base,
      pledgeTotalCents: 44500,
      boostTotalCents: 18900,
    });
    expect(rich.querySelector("[data-money-badges]")).toBeNull();
    expect(screen.queryByText("$445 Pledged")).toBeNull();
    expect(screen.queryByText("$189 Boosted")).toBeNull();
  });

  describe("row 1 — the lead figure", () => {
    it("leads with the vote count, in the card's own numeral class", () => {
      const { container } = renderCard(base);
      expect(lead(container)).toHaveAttribute("data-stat-lead", "votes");
      const numeral = screen.getByText("42");
      expect(numeral.className).toContain("statNumeral");
      // The vote lead wears NO money ink — that is what keeps it byte-identical
      // to the card that shipped before pledging existed.
      expect(numeral.className).not.toContain("gold");
      expect(screen.getByText("Votes")).toBeInTheDocument();
    });

    it("leads with the pledged total past $100, at the SAME numeral size, in gold", () => {
      const { container } = renderCard({ ...base, pledgeTotalCents: 44500 });
      expect(lead(container)).toHaveAttribute("data-stat-lead", "pledged");
      const numeral = screen.getByText("$445");
      // Same size class as the vote lead above: the grid reads as one system.
      expect(numeral.className).toContain("statNumeral");
      expect(numeral.className).toContain("gold");
      expect(screen.getByText("Pledged")).toBeInTheDocument();
    });

    // Strictly above: a card sitting at exactly $100 keeps votes in front.
    it("leaves the vote count leading at exactly $100", () => {
      const { container } = renderCard({ ...base, pledgeTotalCents: 10000 });
      expect(lead(container)).toHaveAttribute("data-stat-lead", "votes");
      expect(screen.getByText("42")).toBeInTheDocument();
    });

    /*
     * The rail card carries the money figures now. It used to carry none, so
     * the same nomination stated a pledged total in the grid and hid it in the
     * rail directly beneath.
     */
    it("states the same money lead at rail scale", () => {
      const { container } = renderCard({ ...base, pledgeTotalCents: 44500 }, "rail");
      expect(lead(container)).toHaveAttribute("data-stat-lead", "pledged");
      expect(screen.getByText("$445")).toBeInTheDocument();
    });
  });

  describe("row 2 — the meta line", () => {
    it("demotes votes and boosts under a money lead, each in its own ink", () => {
      const { container } = renderCard({
        ...base,
        pledgeTotalCents: 44500,
        boostTotalCents: 18900,
      });
      const line = meta(container) as HTMLElement;
      expect(line).toHaveAttribute("data-stat-meta", "filled");
      expect(line.textContent).toBe("42 votes · $189 boosted");
      expect(line.querySelector("[data-stat=votes]")?.className).not.toContain("boost");
      expect(line.querySelector("[data-stat=boosted]")?.className).toContain("boost");
    });

    it("carries pledged then boosted under a vote lead", () => {
      const { container } = renderCard({
        ...base,
        pledgeTotalCents: 4000,
        boostTotalCents: 18900,
      });
      const line = meta(container) as HTMLElement;
      expect(line.textContent).toBe("$40 pledged · $189 boosted");
      expect(line.querySelector("[data-stat=pledged]")?.className).toContain("gold");
      expect(line.querySelector("[data-stat=boosted]")?.className).toContain("boost");
    });

    it("omits an absent figure rather than printing a zero", () => {
      const { container } = renderCard({ ...base, pledgeTotalCents: 4000 });
      const line = meta(container) as HTMLElement;
      expect(line.textContent).toBe("$40 pledged");
      expect(screen.queryByText(/\$0/)).toBeNull();
    });

    /*
     * THE HARD REQUIREMENT. A vote-only card renders the line EMPTY and keeps
     * its height, so a row holding one money card and five vote-only cards
     * bottoms out flat. The height lives on the shared class, so asserting the
     * class is asserting the reservation.
     */
    it("renders the line empty AND present for a vote-only nomination", () => {
      const { container } = renderCard(base);
      const line = meta(container) as HTMLElement;
      expect(line).not.toBeNull();
      expect(line).toHaveAttribute("data-stat-meta", "empty");
      expect(line.textContent).toBe("");
      // The reserved-height class from app/_shared/sections/nominationCard/nominationCardStats.module.css.
      expect(line.className).toContain("meta");
    });
  });

  /*
   * The rail card's own window label. The rising rail counts 30 days and the
   * shelves count all time; the same-looking number must never claim two
   * different windows unlabelled.
   */
  it("carries the window suffix into the rail's vote label", () => {
    renderCard({ ...base, votes: 12 }, "rail");
    expect(screen.getByText("votes")).toBeInTheDocument();

    render(
      <QueryClientProvider client={queryClient}>
        <ExploreNominationCard
          nomination={{ ...base, votes: 12 }}
          surface="explore_rail"
          size="rail"
          voteSuffix="this month"
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText("votes this month")).toBeInTheDocument();
  });
});
