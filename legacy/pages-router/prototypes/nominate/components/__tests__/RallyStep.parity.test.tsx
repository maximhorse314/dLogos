import { render, screen, within } from "@testing-library/react";
import { RallyStep } from "../Steps";
import type { Payoff } from "../logic";
import type { Show, Speaker } from "../data";

/**
 * A8: THE RALLY STEP'S BOTTOM BLOCK IS THE SAME ON EVERY VARIANT.
 *
 * A fan who has just put money down is being asked to do exactly what a fan who
 * has just voted is asked to do, so the controls must not differ: the full-width
 * "Share on X" primary, the platform row under it, Back bottom-left and the quiet
 * secondary bottom-right. Only the copy and the cards ABOVE that block are the
 * variant's own.
 *
 * WHAT WAS ACTUALLY BROKEN: everything in this block already came from one JSX
 * tree with no per-variant branching, so the primary and the platform row were
 * never at risk. Back was — `railLocked` goes true the moment a card is saved and
 * NominateFlow passed it straight into `hideBack`, so the after-pledge and
 * after-boost rallies lost their Back link. That is asserted at the flow, where
 * the prop is decided; asserted here is the invariant it has to preserve.
 *
 * The secondary's LABEL is deliberately still per-variant ("View nomination" for
 * a pledge that exists, "Done" for a rally entry, "Share later" otherwise): it
 * names where the exit goes, and a pledge earning "View nomination" was its own
 * ruling. The ACTION SET is what parity is about, and that is what is pinned.
 */

const speaker = {
  key: "demis",
  name: "Demis Hassabis",
  shortName: "Demis",
  handle: "demishassabis",
  slug: "demis-hassabis",
  imageUrl: "",
} as unknown as Speaker;

const show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
} as unknown as Show;

const payoff = { kind: "join", votes: 120, yourVote: 121, href: "/x" } as unknown as Payoff;

jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), copied: false, canNativeShare: true }),
}));
jest.mock("../shareCard", () => {
  const actual = jest.requireActual("../shareCard");
  return { ...actual, useShareCardDeck: () => ({ get: () => ({ src: undefined, loading: false }) }) };
});

function renderRally(over: Partial<React.ComponentProps<typeof RallyStep>> = {}) {
  const view = render(
    <RallyStep
      speaker={speaker}
      show={show}
      payoff={payoff}
      message={null}
      onMessage={() => undefined}
      onContinue={() => undefined}
      onBack={() => undefined}
      variant="after-vote"
      {...over}
    />
  );
  return view;
}

/** Every control the bottom block is required to render, by accessible name. */
function bottomActions(): string[] {
  return screen
    .getAllByRole("button")
    .map((button) => button.getAttribute("aria-label") ?? button.textContent ?? "")
    .map((label) => label.trim())
    .filter(Boolean);
}

describe("the rally step's bottom block", () => {
  const variants = [
    ["after-vote", {}],
    ["after-pledge", { pledge: { amountCents: 2_500, organizationName: "Girls Who Code" } }],
    ["after-boost", { boost: { amountCents: 1_500 } }],
  ] as const;

  it.each(variants)("renders the same action set for %s", (variant, extra) => {
    renderRally({ variant, ...extra });

    /*
     * The primary and the platform row's X button both answer to "Share on X" —
     * one by its label, one by its aria-label — so both are counted rather than
     * fetched singly.
     */
    expect(screen.getAllByRole("button", { name: /^Share on X$/ })).toHaveLength(2);

    // The platform row, every one of them.
    for (const label of [
      "Copy link",
      "Share with another app",
      "Share by message",
      "Share on X",
      "Copy for Instagram",
      "Share on WhatsApp",
      "Share on Facebook",
    ]) {
      expect(screen.getAllByRole("button", { name: label }).length).toBeGreaterThan(0);
    }

    // Back bottom-left, and the quiet secondary bottom-right.
    expect(screen.getByRole("button", { name: /^Back$/ })).toBeInTheDocument();
  });

  /*
   * THE ONE THAT MATTERS: the three variants' control sets are IDENTICAL, compared
   * as sets rather than item by item, so a control added to one and not the others
   * fails here without anybody having to remember to add an assertion.
   */
  it("gives all three variants byte-identical controls, apart from the exit label", () => {
    const sets = variants.map(([variant, extra]) => {
      const view = renderRally({ variant, deferLabel: "Share later", ...extra });
      const actions = bottomActions().sort();
      view.unmount();
      return actions;
    });
    expect(sets[1]).toEqual(sets[0]);
    expect(sets[2]).toEqual(sets[0]);
  });

  it("hides Back only when the entry has nothing behind it", () => {
    const view = renderRally({ variant: "share", hideBack: true });
    expect(screen.queryByRole("button", { name: /^Back$/ })).not.toBeInTheDocument();
    // The primary and the platform row are unaffected: this is one link, not a
    // different bottom block.
    expect(screen.getAllByRole("button", { name: /^Share on X$/ })).toHaveLength(2);
    expect(within(document.body).getAllByRole("button", { name: "Copy link" })).toHaveLength(1);
    view.unmount();
  });
});
