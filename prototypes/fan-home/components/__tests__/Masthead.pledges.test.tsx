/**
 * THE PLEDGES CELL SHOWS MONEY (Ankit, 2026-08-13).
 *
 * It counted campaigns, which is the one figure a fan does not want in this box: they
 * want to see what they have put behind these conversations, and "2" is not that.
 *
 * The count still decides WHETHER the cell is real; the amount is what it says. Both
 * halves matter, and the second test is the one that keeps the figure honest — a pledge
 * that no longer stands must take its money out of the rail with it.
 */
jest.mock("@/lib/pledging/pledgingUi", () => ({ usePledgingUiEnabled: () => true }));

import { render, screen } from "@testing-library/react";
import { Masthead } from "../Masthead";
import type { Campaign } from "../types";

const campaign = (over: Partial<Campaign> = {}): Campaign =>
  ({
    id: "pod-1:nom-1",
    podcastSlug: "show",
    guestSegment: "guest",
    nomineeName: "Ada Lovelace",
    podcastName: "A Show",
    stepsKnown: true,
    steps: { voted: true, commented: false, shared: false, topic: false, boosted: false, pledged: true },
    ...over,
  }) as Campaign;

const props = {
  firstName: "Ankit",
  questionsFiled: null,
  nextActionsCount: 0,
};

describe("the rail's Pledges cell", () => {
  it("states the fan's own pledged amount, not how many campaigns carry one", () => {
    render(<Masthead {...props} campaigns={[campaign(), campaign({ id: "pod-2:nom-2" })]} pledgedCents={3500} />);

    // Scoped to the cell: "2" appears legitimately elsewhere on the rail (both
    // campaigns are voted), so the claim is about what PLEDGES says, not the page.
    const cell = screen.getByText("Pledges").parentElement;
    expect(cell).toHaveTextContent("$35");
    expect(cell).not.toHaveTextContent(/\b2\b/);
  });

  it("keeps the placeholder when no pledge stands, so a revoked pledge takes its money with it", () => {
    const noPledge = campaign({
      steps: { voted: true, commented: false, shared: false, topic: false, boosted: false, pledged: false },
    });
    render(<Masthead {...props} campaigns={[noPledge]} pledgedCents={0} />);

    expect(screen.getByText("Soon")).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });

  it("does not claim a zero while the pledge read has not answered", () => {
    render(<Masthead {...props} campaigns={[campaign()]} pledgedCents={null} />);

    expect(screen.getByText("Soon")).toBeInTheDocument();
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });
});
