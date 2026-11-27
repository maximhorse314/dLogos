import "@testing-library/jest-dom";
import { render, screen, fireEvent } from "@testing-library/react";
import { NominationBackingRow } from "../NominationBackingRow";
import {
  NOMINATION_PLEDGE_TOOLTIP,
  NOMINATION_RAIL_COPY as COPY,
} from "../nominationPledgeCopy";
import { PLEDGE_CHARGE_CONDITION_SHORT } from "@/lib/pledging/copy";

/**
 * The backing row, asserted on the two properties that are rules rather than layout: a
 * control never claims an act it cannot perform, and the money timing each control implies
 * comes from the copy module rather than from its colour.
 *
 * Radix's tooltip CONTENT only mounts on interaction, and jsdom has no pointer, so the
 * tooltip text itself is asserted at the source (the strings, and that they are composed from
 * `copy.ts` rather than retyped) plus the accessible name on each control. What a fan
 * actually sees on hover belongs to the browser pass.
 */

function pledgeButton() {
  return screen.getByRole("button", { name: COPY.pledgeLabel });
}

function boostButton() {
  return screen.getByRole("button", { name: COPY.boostLabel });
}

describe("NominationBackingRow", () => {
  it("renders nothing at all when neither act is available", () => {
    const { container } = render(<NominationBackingRow />);
    expect(container).toBeEmptyDOMElement();
  });

  /** A divider over an empty row is a rule pointing at nothing. */
  it("does not render its divider when there is no row to divide", () => {
    const { container } = render(<NominationBackingRow withDivider />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders only the control whose handler it was given", () => {
    const { unmount } = render(<NominationBackingRow onPledge={jest.fn()} />);
    expect(pledgeButton()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.boostLabel })).not.toBeInTheDocument();
    unmount();

    render(<NominationBackingRow onBoost={jest.fn()} />);
    expect(boostButton()).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: COPY.pledgeLabel })).not.toBeInTheDocument();
  });

  it("puts Pledge before Boost", () => {
    render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
    const order = screen
      .getAllByRole("button")
      .map((el) => el.getAttribute("data-backing-action"))
      // The info rings are buttons too now, and they carry no action of their own.
      .filter(Boolean);
    expect(order).toEqual(["pledge", "boost"]);
  });

  it("opens the takeover from Pledge and scrolls from Boost", () => {
    const onPledge = jest.fn();
    const onBoost = jest.fn();
    render(<NominationBackingRow onPledge={onPledge} onBoost={onBoost} />);

    fireEvent.click(pledgeButton());
    expect(onPledge).toHaveBeenCalledTimes(1);
    expect(onBoost).not.toHaveBeenCalled();

    fireEvent.click(boostButton());
    expect(onBoost).toHaveBeenCalledTimes(1);
  });

  /**
   * NEITHER CONTROL GATES ON A VOTE (t123 retired boost's vote gate; AR-1 retired
   * pledge's). Both takeovers write the vote themselves, so a rendered control acts
   * for every viewer, and the vote-gated `aria-disabled` state this block used to
   * pin no longer exists.
   */
  describe("before a vote", () => {
    it("boost acts, and is never marked disabled", () => {
      const onBoost = jest.fn();
      render(<NominationBackingRow onBoost={onBoost} />);

      const button = boostButton();
      expect(button).not.toHaveAttribute("aria-disabled");
      expect(button).not.toBeDisabled();

      fireEvent.click(button);
      expect(onBoost).toHaveBeenCalledTimes(1);
    });

    it("pledge acts too (AR-1)", () => {
      const onPledge = jest.fn();
      render(<NominationBackingRow onPledge={onPledge} onBoost={jest.fn()} />);

      const button = pledgeButton();
      expect(button).not.toHaveAttribute("aria-disabled");
      fireEvent.click(button);
      expect(onPledge).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * THE EXPLAINER IS THE (i)'s, NOT THE BUTTON'S.
   *
   * Radix mounts the tooltip CONTENT only on real interaction and jsdom has no pointer, so what
   * is asserted here is the thing that is actually a rule: the ring is a separate, named,
   * keyboard-reachable control, and touching it never performs the act behind it. That a hover
   * over the button body shows nothing follows from the trigger wrapping the ring alone, which
   * is pinned by the ring being the element inside the Radix trigger (`aria-describedby` and
   * `data-state` land on it, never on the button). The rendered hover belongs to the browser
   * pass.
   */
  describe("the info ring", () => {
    const infoRing = (name: string) => screen.getByRole("button", { name });

    it("is a named, keyboard-reachable control inside each button", () => {
      render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);

      for (const [name, action] of [
        [COPY.pledgeInfoLabel, "pledge"],
        [COPY.boostInfoLabel, "boost"],
      ] as const) {
        const ring = infoRing(name);
        expect(ring).toHaveAttribute("tabindex", "0");
        // Inside its own control, so the tooltip is anchored on the ring rather than the button.
        expect(ring.closest("[data-backing-action]")).toHaveAttribute(
          "data-backing-action",
          action
        );
        // The Radix trigger is the ring: its state attribute lives here, not on the button.
        expect(ring).toHaveAttribute("data-state");
        expect(ring.closest("[data-backing-action]")).not.toHaveAttribute("data-state");
      }
    });

    it("does not open the flow behind it, by pointer or by key", () => {
      const onPledge = jest.fn();
      const onBoost = jest.fn();
      render(<NominationBackingRow onPledge={onPledge} onBoost={onBoost} />);

      for (const name of [COPY.pledgeInfoLabel, COPY.boostInfoLabel]) {
        const ring = infoRing(name);
        fireEvent.pointerDown(ring);
        fireEvent.click(ring);
        fireEvent.keyDown(ring, { key: "Enter" });
        fireEvent.keyDown(ring, { key: " " });
      }

      expect(onPledge).not.toHaveBeenCalled();
      expect(onBoost).not.toHaveBeenCalled();
    });
  });

  /**
   * The gleam is the HOUSE one. `gradient-btn` is the class production's primary button
   * carries; `nom-cta` is the scope marker the reduced-motion block keys on, without which
   * that block would either miss these controls or silence every button in the app.
   */
  describe("the gleam reuses the house mechanism (v3.2)", () => {
    it("gives both controls the house hover band and the reduced-motion scope", () => {
      render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
      for (const button of [pledgeButton(), boostButton()]) {
        expect(button).toHaveClass("gradient-btn");
        expect(button).toHaveClass("nom-cta");
      }
    });

    /**
     * RESTATED (user testing, 2026-08-26). This used to pin that Pledge, and only Pledge,
     * carried `gradient-btn-gold` -- a retune of the hover band for a button whose FILL was a
     * gold gradient. The fill is a solid tint now, so a second gold treatment on top of it is
     * emphasis with nothing under it, and the class is gone from the control.
     *
     * What the old assertion existed to protect is the half that survives: the two controls
     * differ by colour family and icon and by nothing structural, and neither one gets an
     * ambient sweep. Keeping the old pin would have meant keeping a class to satisfy a test.
     */
    it("gives the two controls the same band, and neither an ambient sweep", () => {
      render(<NominationBackingRow onPledge={jest.fn()} onBoost={jest.fn()} />);
      for (const button of [pledgeButton(), boostButton()]) {
        expect(button).not.toHaveClass("gradient-btn-gold");
        expect(button).not.toHaveClass("nom-cta-gold-sweep");
      }
    });
  });
});

/**
 * The tooltips' CONTENT, at its source.
 *
 * THESE ASSERTIONS WERE RESTATED, not bent. They used to pin that the pledge tooltip's
 * mechanism half WAS `PLEDGE_CHARGE_CONDITION_SHORT` verbatim. This round's copy is
 * authored (item 10, supplied verbatim by the product owner), so that particular
 * guarantee is gone and pretending otherwise would be worse than replacing it. What
 * survives is the property the old guarantee existed to protect: the tooltip names the
 * charge trigger as CONFIRMED, never as the episode "happening", and it does not claim
 * the money moves today. The shared sentence is asserted alongside it so the two are
 * seen to agree on the trigger even though they are no longer the same string.
 */
describe("the backing row's tooltip copy", () => {
  it("states the purpose first, then the cost, and is composed from both halves", () => {
    expect(NOMINATION_PLEDGE_TOOLTIP).toBe(
      `${COPY.pledgeTooltipPurpose} ${COPY.pledgeTooltipCharge}`
    );
  });

  it("names the charge trigger the way the shared mechanism sentence does", () => {
    // RESTATED, not relaxed: the fan-facing trigger is the PUBLISHED episode now, and both
    // halves of the row have to name it the same way. "confirmed" said something a fan
    // cannot see happen; an episode can be confirmed and never published.
    expect(NOMINATION_PLEDGE_TOOLTIP).toMatch(/only if the episode is published/i);
    expect(PLEDGE_CHARGE_CONDITION_SHORT).toMatch(/only if the episode is published/i);
    // "happens" is the drift the register net bans outright; asserted here too because
    // this string is the one a fan reads on the card itself.
    expect(NOMINATION_PLEDGE_TOOLTIP).not.toMatch(/episode happens/i);
  });

  /**
   * The two controls must not read as variants of one act. Pledging backs the episode and
   * is charged on confirmation; boosting buys promotion. Neither sentence may claim the
   * other's timing.
   */
  it("does not let either tooltip claim the other's act", () => {
    expect(COPY.boostTooltip).toMatch(/promot/i);
    expect(COPY.boostTooltip).not.toMatch(/pledg/i);
    expect(NOMINATION_PLEDGE_TOOLTIP).not.toMatch(/charged today/i);
    expect(NOMINATION_PLEDGE_TOOLTIP).not.toMatch(/promot/i);
  });

  /* The vote-gated boost sentence is GONE with the gate (t123): a string for a
     state that cannot render is a string nothing polices. */
  it("carries no vote-gated boost copy", () => {
    expect((COPY as Record<string, unknown>).boostNeedsVote).toBeUndefined();
  });
});
