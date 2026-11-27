import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NominationCardStats } from "@/components/pledges/NominationCardStats";
import { nominationCardStats } from "@/lib/pledging/cardPrimaryStat";

/**
 * The shared stat area, on its own — every card surface renders THIS, so the
 * hover placement and the reserved meta line are pinned once rather than six
 * times. The hovers read fetch through TanStack, hence the client.
 */
const classes = {
  row: "hostRow",
  numeral: "hostNumeral",
  label: "hostLabel",
  meta: "hostMeta",
  hover: "hostHover",
};

function renderStats(
  stats: ReturnType<typeof nominationCardStats>,
  identity: { podcastId: string; xHandle?: string | null } = { podcastId: "pod-1", xHandle: "ada" }
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NominationCardStats stats={stats} classes={classes} {...identity} />
    </QueryClientProvider>
  );
}

/** A hover trigger is the focusable wrapper Radix renders; no identity, no wrapper. */
const triggerAround = (el: Element | null) => el?.closest("[tabindex]") ?? null;

describe("NominationCardStats", () => {
  it("puts the top-backers hover on the pledged LEAD figure", () => {
    const { container } = renderStats(
      nominationCardStats({ votes: 24, pledgeTotalCents: 44500 })
    );
    expect(triggerAround(screen.getByText("$445"))).not.toBeNull();
    // The lead's trigger is the host's own box, so the figure keeps the card's
    // gap and alignment instead of being squeezed into a pill.
    expect(triggerAround(screen.getByText("$445"))?.className).toContain("hostHover");
    // The demoted vote count is not a money figure and carries no hover.
    const votes = container.querySelector("[data-stat=votes]");
    expect(triggerAround(votes)).toBeNull();
  });

  it("puts the hovers on the meta figures — backers on pledged, boosters on boosted", () => {
    const { container } = renderStats(
      nominationCardStats({ votes: 24, pledgeTotalCents: 4000, boostTotalCents: 18900 })
    );
    expect(triggerAround(container.querySelector("[data-stat=pledged]"))).not.toBeNull();
    expect(triggerAround(container.querySelector("[data-stat=boosted]"))).not.toBeNull();
    // A vote lead is not a money figure; no hover on it.
    expect(triggerAround(screen.getByText("24"))).toBeNull();
  });

  /*
   * A card that does not know WHO the nominee is cannot ask who contributed.
   * The figure still stands; it just carries no hover — the same degrade the
   * money badges always did.
   */
  it("renders the figures with no hover when the card has no nominee identity", () => {
    const { container } = renderStats(
      nominationCardStats({ votes: 24, pledgeTotalCents: 44500, boostTotalCents: 18900 }),
      { podcastId: "", xHandle: null }
    );
    expect(screen.getByText("$445")).toBeInTheDocument();
    expect(triggerAround(screen.getByText("$445"))).toBeNull();
    expect(triggerAround(container.querySelector("[data-stat=boosted]"))).toBeNull();
  });

  it("reserves the meta line even with nothing to put in it", () => {
    const { container } = renderStats(nominationCardStats({ votes: 24 }));
    const line = container.querySelector("[data-stat-meta]") as HTMLElement;
    expect(line).toHaveAttribute("data-stat-meta", "empty");
    expect(line.textContent).toBe("");
    // The reserved height rides on this module's own class, beside the host's type.
    expect(line.className).toContain("meta");
    expect(line.className).toContain("hostMeta");
  });

  it("keeps the lead at the host's numeral size in both cases", () => {
    const { unmount } = renderStats(nominationCardStats({ votes: 24 }));
    expect(screen.getByText("24").className).toContain("hostNumeral");
    unmount();

    renderStats(nominationCardStats({ votes: 24, pledgeTotalCents: 44500 }));
    const money = screen.getByText("$445");
    expect(money.className).toContain("hostNumeral");
    expect(money.className).toContain("gold");
  });

  /*
   * The weak-count rule belongs to fan home's suggestions (t61): a vote count
   * under 25 never renders as a numeral. It stops at the vote lead — a pledged
   * figure is a different claim, and a dollar is a dollar at any size.
   */
  it("lets a surface replace a weak VOTE lead, but never a money lead", () => {
    const weak = "Early: be one of the first voices";
    const withWeakLead = (stats: ReturnType<typeof nominationCardStats>) => (
      <QueryClientProvider client={new QueryClient()}>
        <NominationCardStats
          stats={stats}
          classes={classes}
          podcastId="pod-1"
          xHandle="ada"
          weakVoteLead={weak}
        />
      </QueryClientProvider>
    );

    const { unmount } = render(withWeakLead(nominationCardStats({ votes: 3 })));
    expect(screen.getByText(weak)).toBeInTheDocument();
    expect(screen.queryByText("3")).toBeNull();
    unmount();

    render(withWeakLead(nominationCardStats({ votes: 3, pledgeTotalCents: 44500 })));
    expect(screen.getByText("$445")).toBeInTheDocument();
    expect(screen.queryByText(weak)).toBeNull();
  });
});
