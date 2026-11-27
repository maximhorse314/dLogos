import React from "react";
import { render, screen } from "@testing-library/react";
import { MatchSummary } from "../MatchSummary";
import { matchDeckData } from "../data";
import { tallyDecisions } from "../deckLogic";
import type { MatchDecision } from "../types";

/**
 * The recap only appears after a deck is cleared, which puts it out of reach of
 * a quick manual pass — so its render is pinned here instead.
 */
function decisionsFor(deck = matchDeckData): MatchDecision[] {
  return [
    { itemId: deck[0].id, action: "vote", pledgedUsd: 25, commented: true, rallied: true },
    { itemId: deck[1].id, action: "save", pledgedUsd: 0, commented: false, rallied: false },
    { itemId: deck[2].id, action: "skip", pledgedUsd: 0, commented: false, rallied: false },
  ];
}

describe("MatchSummary", () => {
  it("reports the run and lists what was kept", () => {
    const decisions = decisionsFor();
    render(
      <MatchSummary
        tally={tallyDecisions(decisions)}
        decisions={decisions}
        deck={matchDeckData}
        size={3}
        remaining={12}
        onExtend={() => undefined}
      />
    );

    expect(screen.getByText(/Deck cleared/)).toBeInTheDocument();
    expect(screen.getByText(/You moved 1 room today and put \$25 behind them/)).toBeInTheDocument();

    // Kept rows only — the voted and saved cards, never the skipped one.
    // ("Passed" still appears above as a stat-tile label, hence counting rows.)
    expect(screen.getByText(/Vote · \$25 pledged · commented · rallied/)).toBeInTheDocument();
    expect(screen.getByText("Saved for later")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    expect(screen.getByRole("button", { name: /Keep swiping — 12 more/ })).toBeInTheDocument();
  });

  it("offers a way out instead of a dead end when nothing landed", () => {
    render(
      <MatchSummary
        tally={{ voted: 0, saved: 0, passed: 3, pledgedUsd: 0 }}
        decisions={[]}
        deck={matchDeckData}
        size={3}
        remaining={0}
        onExtend={() => undefined}
      />
    );

    expect(screen.getByText(/Nothing landed today/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Browse every room/ })).toHaveAttribute("href", "/");
  });
});
