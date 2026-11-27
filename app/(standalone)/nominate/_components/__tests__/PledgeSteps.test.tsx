/**
 * The pledge step, RENDERED.
 *
 * The flow-level suite stubs these components, so it can only check what the machine
 * passes them — it declared `data-presets` and never asserted it, and nothing looked at
 * the radiogroup at all. Accessibility semantics and "did the configured presets reach
 * the screen" are DOM facts, and this is where they get checked.
 *
 * Stripe is stubbed: `PledgeSteps` imports `@stripe/react-stripe-js` at module scope for
 * the pay step's form, and the amount step neither uses nor needs it.
 */
import React from "react";
import { readFileSync } from "fs";
import { join } from "path";
import { render, screen, fireEvent, within, act, waitFor } from "@testing-library/react";
import { PledgeAmountStep } from "../islands/PledgeSteps";
import { PledgeCardFields } from "../islands/PledgeCardFields";
import { RecentPledgeLine } from "../islands/RecentPledgeLine";
import { ImageFallbacks } from "@/app/_shared/islands/ImageFallbacks";
import { PLEDGE_TAKEOVER_COPY } from "@/lib/nominate/pledgeLogic";
import { PLEDGE_CHARGE_CONDITION_SHORT, PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import { buildPledgeConsentText, formatConsentMoney } from "@/lib/pledging/shared";
import type { Show, Speaker } from "@/lib/nominate/data";
import type { NominationBeneficiaryState } from "../../_lib/beneficiary";

const EXIT = { href: "/nominate/rally?podcast=dwarkesh&guest=demis-hassabis", label: PLEDGE_TAKEOVER_COPY.exitWithoutPledging };

jest.mock("@stripe/react-stripe-js", () => ({
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => null,
  useElements: () => null,
}));

jest.mock("../PairChip", () => ({
  PairChip: () => <div data-testid="pair-chip" />,
}));

/* The step's lazy parts (`pledgeLazy.tsx`, `next/dynamic`) resolve after a tick; here they are the modules themselves, synchronous. */
jest.mock("../islands/pledgeLazy", () => ({
  PledgeCardForm: jest.requireActual("../islands/PledgeCardFields").PledgeCardForm,
  PledgeProgress: jest.requireActual("../islands/PledgeProgress").PledgeProgress,
  PledgeCelebration: jest.requireActual("../islands/PledgeCelebration").PledgeCelebration,
  preloadPledgeCelebration: () => undefined,
  RecentPledgeLine: jest.requireActual("../islands/RecentPledgeLine").RecentPledgeLine,
  FeeTooltip: jest.requireActual("../islands/PledgeTooltips").FeeTooltip,
  NameChoiceTooltip: jest.requireActual("../islands/PledgeTooltips").NameChoiceTooltip,
}));

const speaker: Speaker = {
  key: "demis-hassabis",
  slug: "demis-hassabis",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: "demishassabis",
  name: "Demis Hassabis",
  shortName: "Demis",
  imageUrl: "",
  openCount: 1,
  totalVotes: 20,
};

const show: Show = {
  key: "dwarkesh",
  slug: "dwarkesh",
  id: "00000000-0000-4000-8000-000000000001",
  name: "Dwarkesh Podcast",
  imageUrl: "",
  totals: { nominations: 10, votes: 200 },
  domains: [],
};

const beneficiaryReady: NominationBeneficiaryState = {
  status: "ready",
  beneficiary: {
    organization: {
      id: "org-1",
      name: "Girls Who Code",
      ein: "12-3456789",
      website_url: "https://girlswhocode.com",
      display_description: "Closing the gender gap in tech.",
      image_url: null,
    },
    assignment_id: "assign-1",
    set_by_role: "admin",
  },
};

function renderStep(over: Partial<React.ComponentProps<typeof PledgeAmountStep>> = {}) {
  const onAmount = jest.fn();
  const utils = render(
    <PledgeAmountStep
      speaker={speaker}
      show={show}
      beneficiaryState={beneficiaryReady}
      amountCents={null}
      onAmount={onAmount}
      isPublic
      onIsPublic={jest.fn()}
      onContinue={jest.fn()}
      exit={EXIT}
      {...over}
    />
  );
  return { ...utils, onAmount };
}

/*
 * SCOPED TO THE AMOUNT GROUP, so a future second group on the step cannot leak into the
 * preset counts.
 */
/* The beneficiary card collapses its chooser, mission, EIN and website behind a caret
   (2026-10-07 round); tests about those open it first. */
function openBeneficiaryCard() {
  fireEvent.click(within(screen.getByTestId("pledge-beneficiary")).getByRole("button", { name: /^More about / }));
}

function amountOptions(): HTMLElement[] {
  return within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio");
}

describe("the amount presets are a real radiogroup (I7)", () => {
  it("renders the podcast's own configured presets, not a default ladder", () => {
    renderStep({ configuredPresets: [2_000, 4_000] });
    const options = amountOptions();
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("$20");
    expect(options[1]).toHaveTextContent("$40");
  });

  it("falls back to the shipped six amounts when the podcast configures none", () => {
    renderStep();
    expect(amountOptions()).toHaveLength(6);
  });

  it("keeps one tab stop, on the first option while nothing is chosen", () => {
    renderStep({ configuredPresets: [2_000, 4_000] });
    const options = amountOptions();
    expect(options.filter((o) => o.getAttribute("tabindex") === "0")).toHaveLength(1);
    expect(options[0]).toHaveAttribute("tabindex", "0");
  });

  it("moves the tab stop to the chosen option", () => {
    renderStep({ configuredPresets: [2_000, 4_000], amountCents: 4_000 });
    const options = amountOptions();
    expect(options[1]).toHaveAttribute("tabindex", "0");
    expect(options[0]).toHaveAttribute("tabindex", "-1");
    expect(options[1]).toHaveAttribute("aria-checked", "true");
    expect(options[0]).toHaveAttribute("aria-checked", "false");
  });

  it("selects with the arrow keys, and wraps within the presets", () => {
    const { onAmount } = renderStep({ configuredPresets: [2_000, 4_000], amountCents: 2_000 });
    const group = screen.getByRole("radiogroup", { name: "Pledge amount" });
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(onAmount).toHaveBeenLastCalledWith(4_000);
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(onAmount).toHaveBeenLastCalledWith(4_000);
  });

  it("ignores keys that are not the group's own", () => {
    const { onAmount } = renderStep({ configuredPresets: [2_000, 4_000], amountCents: 2_000 });
    fireEvent.keyDown(screen.getByRole("radiogroup", { name: "Pledge amount" }), { key: "Tab" });
    expect(onAmount).not.toHaveBeenCalled();
  });
});

/* Item 5 of the 2026-10-07 round: the one-time / monthly row is gone. Monthly does not
   exist, so the row only ever offered one real choice. */
describe("there is no cadence row", () => {
  it("offers no one-time or monthly choice", () => {
    renderStep();
    expect(screen.queryByRole("radiogroup", { name: "How often" })).toBeNull();
    expect(screen.queryByText(/monthly/i)).toBeNull();
  });
});

describe("the suggested amount", () => {
  it("marks $25 on the shipped ladder, and only $25", () => {
    renderStep({ amountCents: 2_500 });
    const marked = amountOptions().filter((o) => within(o).queryByText("Suggested"));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("$25");
  });

  it("marks nothing on a ladder without $25", () => {
    renderStep({ configuredPresets: [2_000, 4_000] });
    expect(screen.queryByText("Suggested")).toBeNull();
  });
});

describe("the custom amount is a field that is always there", () => {
  it("renders the field from the start, labelled and outside the preset group", () => {
    renderStep();
    const field = screen.getByLabelText(PLEDGE_TAKEOVER_COPY.amountCustomFieldLabel);
    expect(field.tagName).toBe("INPUT");
    expect(screen.getByRole("radiogroup", { name: "Pledge amount" })).not.toContainElement(field);
  });

  it("reads a typed amount in dollars and unchecks the presets", () => {
    const { onAmount, rerender } = renderStep({ amountCents: 2_500 });
    fireEvent.change(screen.getByTestId("pledge-custom-amount"), { target: { value: "42" } });
    expect(onAmount).toHaveBeenLastCalledWith(4_200);
    rerender(
      <PledgeAmountStep
        speaker={speaker}
        show={show}
        beneficiaryState={beneficiaryReady}
        amountCents={4_200}
        onAmount={onAmount}
        isPublic
        onIsPublic={jest.fn()}
        onContinue={jest.fn()}
        exit={EXIT}
      />,
    );
    expect(amountOptions().every((o) => o.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("clears the field when a preset is chosen", () => {
    renderStep();
    const field = screen.getByTestId("pledge-custom-amount") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "42" } });
    fireEvent.click(amountOptions()[0]);
    expect(field.value).toBe("");
  });
});

/* The line is the frame's hole now (`PledgeFrame`); the step renders it where `recent` goes. */
const renderRecent = (pledges: React.ComponentProps<typeof RecentPledgeLine>["pledges"]) => renderStep({ recent: <RecentPledgeLine pledges={pledges} /> });

describe("the recent pledges line", () => {
  it("states a real recent pledge under the amounts", () => {
    renderRecent([{ name: "Emma S.", amountCents: 25_000 }, { name: "Raj P.", amountCents: 5_000 }]);
    expect(screen.getByTestId("pledge-recent-line")).toHaveTextContent("Emma S. pledged $250");
  });

  it("keeps its place without recent public pledges, and says so", () => {
    renderRecent([]);
    expect(screen.queryByTestId("pledge-recent-line")).toBeNull();
    const none = screen.getByTestId("pledge-recent-none");
    expect(none).toHaveTextContent(PLEDGE_TAKEOVER_COPY.recentPledgesNone);
    expect(none).not.toHaveAttribute("aria-hidden");
  });

  it("keeps its place, empty and hidden, when the board could not be read (no claim of none)", () => {
    renderRecent(null);
    const none = screen.getByTestId("pledge-recent-none");
    expect(none).toHaveAttribute("aria-hidden", "true");
    expect(none).toHaveClass("invisible");
  });

  it("can be dismissed", () => {
    renderRecent([{ name: "Emma S.", amountCents: 25_000 }]);
    fireEvent.click(screen.getByRole("button", { name: "Hide recent pledges" }));
    expect(screen.queryByTestId("pledge-recent-line")).toBeNull();
  });

  it("is not a live region, so a screen reader is not interrupted every four seconds", () => {
    renderRecent([{ name: "Emma S.", amountCents: 25_000 }, { name: "Raj P.", amountCents: 5_000 }]);
    const line = screen.getByTestId("pledge-recent-line");
    expect(line.querySelector("[aria-live]")).toBeNull();
    expect(line.closest("[aria-live]")).toBeNull();
  });
});

describe("the money the step states", () => {
  /*
   * RESTATED (P6 item 17). This asserted that the fee's authorized clause — "You authorize
   * dLogos to retain $1.25 of that amount as its platform fee" — rendered as its own
   * paragraph under the receipt. That paragraph was removed on instruction.
   *
   * WHAT THE TEST HAS TO PROVE NOW IS THE PART THAT MATTERS, and it is stronger than the
   * assertion it replaces: the clause is gone from the SCREEN and still present in the
   * ARTIFACT. The display was a duplicate of a sentence `buildPledgeConsentText` composes
   * into the hashed preimage, which the pay step renders verbatim in its terms panel, so
   * the authorization a fan gives is unchanged. A future edit that reached into `copy.ts`
   * and dropped the clause itself would fail this, which the old test could not have
   * caught either way.
   */
  it("keeps the fee's authorized clause in the consent preimage, not as a second paragraph", () => {
    renderStep({ amountCents: 2_500 });
    const clause = PLEDGE_CONSENT_CLAUSES.fee(formatConsentMoney(125));

    expect(screen.queryByTestId("pledge-fee-clause")).not.toBeInTheDocument();
    expect(screen.queryByText(clause)).not.toBeInTheDocument();

    // The obligation itself is untouched: it is still a clause of the hashed artifact.
    expect(
      buildPledgeConsentText({
        totalAmountCents: 2_500,
        earmarkCents: 2_375,
        feeCents: 125,
        beneficiaryName: "Girls Who Code",
        beneficiaryEin: "12-3456789",
        beneficiaryAssignmentId: "assign-1",
        expiresAt: "2026-11-04T00:00:00.000Z",
        isPublic: true,
      })
    ).toContain(clause);
  });

  /*
   * THE ASSIGNMENT LINE IS GONE (live round, 2026-08-18). "This organization is the
   * named recipient for this nomination." restated the card's own subject one line
   * above the green release line that already names who receives what — filler on the
   * step where the fan is deciding. The mechanism fact it carried is unchanged where it
   * is load-bearing: the consent artifact still records the named recipient, its EIN
   * and the beneficiary assignment id.
   */
  it("does not restate the assignment on the beneficiary card", () => {
    renderStep({ amountCents: 2_500 });
    const card = screen.getByTestId("pledge-beneficiary");

    expect(card.textContent).not.toMatch(/named recipient for this nomination/i);
    // What the card is FOR still stands: the organization and what it receives. The
    // mission is one tap away since the 2026-10-07 round collapsed the card.
    expect(card).toHaveTextContent("Girls Who Code");
    expect(card).toHaveTextContent("Girls Who Code receives $23.75");
  });

  /* The fee is named in full and its reason is one keyboard-reachable control away. */
  it("names the platform fee and offers the reason for it", () => {
    renderStep({ amountCents: 2_500 });
    const receipt = screen.getByTestId("pledge-receipt");

    expect(receipt).toHaveTextContent("dLogos platform fee");
    // Never the short form: one term per concept across the consent, the receipts and here.
    expect(receipt.textContent).not.toMatch(/dLogos fee\b/);

    const info = screen.getByTestId("pledge-fee-info");
    expect(info.tagName).toBe("BUTTON");
    expect(info).toHaveAccessibleName("About the dLogos platform fee");
  });

  /*
   * THE TOOLTIP OPENS, BY BOTH ROUTES (live report, 2026-08-18: "renders but hovering
   * shows nothing"). The trigger is uncontrolled and brings its own provider, so the
   * state machine is Radix's own — these pin that it is still uncontrolled, because a
   * controlled root silently discards the delayed open Radix schedules and is the
   * regression that reads exactly like a dead icon.
   *
   * Keyboard is not a nicety here: an icon that answers only a mouse withholds the
   * fee's reason from anyone not using one.
   */
  it("opens the fee tooltip on keyboard focus", async () => {
    renderStep({ amountCents: 2_500 });
    const info = screen.getByTestId("pledge-fee-info");

    expect(info).toHaveAttribute("data-state", "closed");
    fireEvent.focus(info);
    await act(async () => {
      await Promise.resolve();
    });

    expect(info.getAttribute("data-state")).not.toBe("closed");
    expect(document.body.textContent).toContain(PLEDGE_TAKEOVER_COPY.receiptFeeTooltip);
  });

  it("opens the fee tooltip on hover", async () => {
    renderStep({ amountCents: 2_500 });
    const info = screen.getByTestId("pledge-fee-info");

    // Radix opens on a real pointer, and ignores touch — so the event must carry
    // pointerType "mouse" or the trigger correctly does nothing.
    fireEvent.pointerEnter(info, { pointerType: "mouse" });
    fireEvent.pointerMove(info, { pointerType: "mouse" });

    // The provider carries a 120ms delay, so the open is scheduled, not immediate.
    await waitFor(() => {
      expect(info.getAttribute("data-state")).not.toBe("closed");
    });
    expect(document.body.textContent).toContain(PLEDGE_TAKEOVER_COPY.receiptFeeTooltip);
  });

  /*
   * THE ROOT CAUSE OF THE DEAD TOOLTIP, pinned where it can be seen. The content is
   * PORTALLED to <body>, so it is a SIBLING of the modal shells this flow renders
   * inside (`NominateModal` / `EngageModal`, both `fixed inset-0 z-[100]`) rather than
   * a descendant — the two compete in the root stacking context. At the shared
   * primitive's old `z-50` the tooltip opened and was painted BEHIND the modal, which
   * is indistinguishable from a trigger that does nothing. It must out-rank the modal
   * layer in the ENGAGE MODAL mount as well as on the bare /nominate page.
   */
  it("paints the tooltip above the modal shell it can be rendered inside", async () => {
    renderStep({ amountCents: 2_500 });
    fireEvent.focus(screen.getByTestId("pledge-fee-info"));
    await act(async () => {
      await Promise.resolve();
    });

    const content = document.querySelector("[data-radix-popper-content-wrapper] > *");
    expect(content).not.toBeNull();
    const zClass = Array.from((content as HTMLElement).classList).find((c) =>
      c.startsWith("z-")
    );
    const layer = Number(zClass?.replace(/^z-\[?|\]$/g, ""));
    // 100 is the modal shell, 105 its auth dim, 110 the auth dialog above it.
    expect(layer).toBeGreaterThan(110);
  });

  /*
   * The condition, as a whole sentence naming THIS pairing (P6 item 16). It used to be a
   * fragment in a right-aligned money column, readable only if you read its label first.
   */
  /*
   * "PUBLISHED", not "confirmed" (vocabulary ruling, 2026-08-19). The trigger for
   * the charge is the episode being published, and the whole product now says so
   * in one word; the assertion is the full sentence so a partial sweep that left
   * one surface on the old term would fail here rather than ship a page where the
   * two words sit side by side.
   */
  /* Item 11 of the 2026-10-07 round: the summary box said the charge condition twice
     over (its own sentence plus the line under the toggle). One line now, outside it. */
  it("keeps the charge condition out of the summary box, stated once on the step", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.queryByTestId("pledge-charge-condition")).toBeNull();
    expect(screen.getByTestId("pledge-receipt").textContent).not.toMatch(/charged only if/i);
    // Once, in the quiet line under the press (2026-10-07 review: less text).
    expect(screen.getByTestId("pledge-fine-print")).toHaveTextContent(PLEDGE_CHARGE_CONDITION_SHORT);
    // Visible text only: the rotating title lays every pair out (hidden) to hold its height.
    const visible = document.body.cloneNode(true) as HTMLElement;
    visible.querySelectorAll("[aria-hidden=\"true\"]").forEach((node) => node.remove());
    expect(visible.textContent?.split(PLEDGE_CHARGE_CONDITION_SHORT).length).toBe(2);
  });

  it("states no receipt at all before there is a valid amount", () => {
    renderStep({ amountCents: null });
    expect(screen.queryByTestId("pledge-receipt")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-fee-info")).not.toBeInTheDocument();
  });

  /* C2's third state, in the DOM: nothing passes stats today, so this is what renders. */
  it("claims nothing about the board while the totals are unknown", () => {
    renderStep();
    expect(screen.queryByText(/first pledge/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/pledged so far/i)).not.toBeInTheDocument();
    expect(screen.getByTestId("pledge-title").textContent).not.toMatch(/backers? so far/);
  });

  /* RESTATED (item 19): the board line is the first title pair's subtext now. */
  it("names the total and the count once they are known", () => {
    renderStep({ stats: { totalAmountCents: 5_000, uniqueBackers: 3 } });
    expect(screen.getByTestId("pledge-title")).toHaveTextContent("$50 from 3 backers so far.");
  });
});

describe("the beneficiary is read, never chosen (D4)", () => {
  it("renders the assignment with no way to change it", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Girls Who Code");
    // No picker: not a combobox, not a list of organizations to choose between.
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  /* An admin's choice must never be described as the host's. */
  /* The chooser, not the scope: a fan has to be able to tell whose endorsement this is. */
  it("names dLogos as the chooser for an admin assignment", () => {
    renderStep();
    openBeneficiaryCard();
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Chosen by dLogos");
    expect(screen.getByTestId("pledge-beneficiary")).not.toHaveTextContent("Chosen by the show");
  });

  describe("a nomination with several causes", () => {
    const second = {
      ...beneficiaryReady.beneficiary,
      organization: { ...beneficiaryReady.beneficiary.organization, id: "org-2", name: "Second Cause" },
      assignment_id: "assign-2",
      position: 2,
      chosen_by: "speaker" as const,
    };
    const several = {
      status: "ready",
      beneficiary: {
        ...beneficiaryReady.beneficiary,
        position: 1,
        chosen_by: "dlogos" as const,
        beneficiaries: [{ ...beneficiaryReady.beneficiary, position: 1, chosen_by: "dlogos" as const }, second],
      },
    } as NominationBeneficiaryState;

    it("offers every cause in the card's name line, grouped by its chooser, and reports the pick", () => {
      const onPickBeneficiary = jest.fn();
      renderStep({ beneficiaryState: several, onPickBeneficiary });

      // Inside the cause card (its slot), not above it: nothing is added to the step.
      const select = within(screen.getByTestId("pledge-beneficiary")).getByRole("combobox", {
        name: PLEDGE_TAKEOVER_COPY.beneficiaryPickLabel,
      });
      expect(select).toHaveValue(beneficiaryReady.beneficiary.organization.id);
      expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Girls Who Code", "Second Cause"]);
      expect(Array.from(select.querySelectorAll("optgroup")).map((g) => g.getAttribute("label"))).toEqual([
        "Chosen by dLogos",
        "Chosen by the speaker",
      ]);

      fireEvent.change(select, { target: { value: "org-2" } });
      expect(onPickBeneficiary).toHaveBeenCalledWith("org-2");
    });

    it("shows the picked cause's card and names the speaker as its chooser", () => {
      renderStep({ beneficiaryState: several, selectedBeneficiary: second, onPickBeneficiary: jest.fn() });
      openBeneficiaryCard();

      // The select lists every cause, so its value (not the card's text) says which one is shown.
      expect(screen.getByTestId("pledge-beneficiary-select")).toHaveValue("org-2");
      expect(screen.getByRole("button", { name: /^More about / })).toHaveAccessibleName(/Second Cause/);
      expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Chosen by the speaker");
    });

    it("shows no selector while the step's data is pending, only the cause's pulse", () => {
      const { container } = renderStep({ pending: true, beneficiaryState: several, onPickBeneficiary: jest.fn() });
      expect(screen.queryByTestId("pledge-beneficiary-select")).toBeNull();
      expect(screen.queryByRole("combobox")).toBeNull();
      expect(screen.queryByTestId("pledge-beneficiary")).toBeNull();
      // BeneficiaryPulse: the card's box, hidden from assistive tech, with no control in it.
      const pulse = container.querySelector(".pledgeBenSlot .pledgeBeneficiary");
      expect(pulse).not.toBeNull();
      expect(pulse).toHaveAttribute("aria-hidden", "true");
      expect(pulse?.querySelector("select")).toBeNull();
    });

    it("labels a podcaster's cause with no chosen_by as the show's, as the card does", () => {
      const showsCause = {
        ...beneficiaryReady.beneficiary,
        organization: { ...beneficiaryReady.beneficiary.organization, id: "org-3", name: "Show Cause" },
        assignment_id: "assign-3",
        position: 2,
        set_by_role: "podcaster" as const,
      };
      const first = { ...beneficiaryReady.beneficiary, position: 1 };
      const state = { status: "ready", beneficiary: { ...first, beneficiaries: [first, showsCause] } } as NominationBeneficiaryState;
      renderStep({ beneficiaryState: state, selectedBeneficiary: showsCause, onPickBeneficiary: jest.fn() });

      const select = screen.getByTestId("pledge-beneficiary-select");
      expect(Array.from(select.querySelectorAll("optgroup")).map((g) => g.getAttribute("label"))).toEqual(["Chosen by dLogos", "Chosen by the show"]);
      const showGroup = Array.from(select.querySelectorAll("optgroup")).find((g) => g.label === "Chosen by the show") as HTMLElement;
      expect(within(showGroup).getAllByRole("option").map((o) => o.textContent)).toEqual(["Show Cause"]);
      // The card's own chooser line says the same.
      openBeneficiaryCard();
      expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Chosen by the show");
    });

    it("shows no selector for a single cause: the name is plain text", () => {
      renderStep({ onPickBeneficiary: jest.fn() });
      expect(screen.queryByTestId("pledge-beneficiary-select")).toBeNull();
      expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Girls Who Code");
    });
  });

  it("says chosen-by-the-show only when the podcaster set it", () => {
    renderStep({
      beneficiaryState: {
        ...beneficiaryReady,
        beneficiary: { ...beneficiaryReady.beneficiary, set_by_role: "podcaster" },
      } as NominationBeneficiaryState,
    });
    openBeneficiaryCard();
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Chosen by the show");
  });

  it("shows the Every.org logo without cropping it", () => {
    renderStep({
      beneficiaryState: {
        ...beneficiaryReady,
        beneficiary: {
          ...beneficiaryReady.beneficiary,
          organization: {
            ...beneficiaryReady.beneficiary.organization,
            image_url: "https://res.cloudinary.com/every-org/image/upload/logo.png",
          },
        },
      } as NominationBeneficiaryState,
    });
    const logo = screen.getByRole("img", { name: "Girls Who Code logo" });
    expect(logo.getAttribute("src")).toContain("res.cloudinary.com");
    expect(logo.getAttribute("src")).not.toContain("image-proxy");
    expect(logo).toHaveClass("pledgeBenLogo");
  });

  it("uses initials when the Every.org logo is malformed or fails to load", () => {
    const malformed = renderStep({
      beneficiaryState: {
        ...beneficiaryReady,
        beneficiary: {
          ...beneficiaryReady.beneficiary,
          organization: {
            ...beneficiaryReady.beneficiary.organization,
            image_url: "not-a-url",
          },
        },
      } as NominationBeneficiaryState,
    });
    expect(screen.queryByRole("img", { name: /Girls Who Code logo/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("GW");
    expect(malformed.container.innerHTML).not.toContain("podcast_banner");
    malformed.unmount();

    // A logo that fails is hidden by the document's one fallback path, over the initials.
    render(<ImageFallbacks />);
    renderStep({
      beneficiaryState: {
        ...beneficiaryReady,
        beneficiary: {
          ...beneficiaryReady.beneficiary,
          organization: {
            ...beneficiaryReady.beneficiary.organization,
            image_url: "https://res.cloudinary.com/every-org/image/upload/logo.png",
          },
        },
      } as NominationBeneficiaryState,
    });
    const logo = screen.getByRole("img", { name: "Girls Who Code logo" });
    fireEvent.error(logo);
    const hide = document.querySelector("style")?.textContent ?? "";
    expect(hide).toContain(`img[src="${logo.getAttribute("src")}"]{visibility:hidden!important}`);
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("GW");
  });

  /* Item 6 of the 2026-10-07 round: the card was taking too much room. It states who and
     how much up front; the mission, chooser, EIN and website sit behind a caret. */
  it("states the cause and its earmark up front, and the rest behind a caret", () => {
    renderStep({ amountCents: 2_500 });
    const card = screen.getByTestId("pledge-beneficiary");
    expect(card).toHaveTextContent("Girls Who Code receives $23.75");
    expect(card).not.toHaveTextContent("Closing the gender gap in tech.");
    expect(card).not.toHaveTextContent("12-3456789");

    const caret = within(card).getByRole("button", { name: /more about girls who code/i });
    expect(caret).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(caret);
    expect(caret).toHaveAttribute("aria-expanded", "true");
    expect(card).toHaveTextContent("Closing the gender gap in tech.");
    expect(card).toHaveTextContent("12-3456789");
    expect(within(card).getByRole("link", { name: "Website" })).toHaveAttribute("href", "https://girlswhocode.com");
  });

  /*
   * The gate is the beneficiary, not only the amount: D4 puts it inside the hashed
   * consent, so a pledge cannot be prepared without one, and an amount-only gate would
   * land the fan on a payment step with no form and nothing explaining it.
   */
  it("holds Continue until both an amount and a beneficiary exist", () => {
    const { unmount } = renderStep({ amountCents: 2_500 });
    expect(screen.getByTestId("pledge-press")).toBeEnabled();
    unmount();

    renderStep({
      amountCents: 2_500,
      beneficiaryState: { status: "unconfigured", message: "Not accepting pledges yet." },
    });
    expect(screen.getByTestId("pledge-press")).toBeDisabled();
  });

  /*
   * "unconfigured" is a claim about the nomination; "unreachable" is a claim about us.
   * Telling a fan on a dropped connection that someone's campaign is closed is a false
   * statement about a third party, so only the first branch may say it.
   */
  it("keeps a failed read apart from a nomination with no beneficiary", () => {
    const { unmount } = renderStep({
      beneficiaryState: { status: "unconfigured", message: "Not accepting pledges yet." },
    });
    expect(screen.getByTestId("beneficiary-unavailable")).toBeInTheDocument();
    unmount();

    renderStep({
      beneficiaryState: {
        status: "unreachable",
        message: "We could not load the pledge details.",
        retry: jest.fn(),
      },
    });
    expect(screen.getByTestId("beneficiary-unreachable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
  });

  /* The designed empty cause: the cause's place keeps the reserved height (a hidden copy of the pulses holds it). */
  it("fills the cause's place with the empty cause, held at the frame's height", () => {
    const { container } = renderStep({
      amountCents: 2_500,
      beneficiaryState: { status: "unconfigured", message: "This nomination is not accepting pledges yet." },
    });
    const slot = container.querySelector(".pledgeBenSlot");
    const sizer = slot?.querySelector(".pledgeBenSizer");
    expect(sizer).toHaveAttribute("aria-hidden", "true");
    expect(sizer?.querySelector(".pledgeBeneficiary")).not.toBeNull();
    expect(sizer?.querySelector(".pledgeReceipt")).not.toBeNull();
    const empty = within(slot as HTMLElement).getByTestId("beneficiary-unavailable");
    expect(empty).toHaveTextContent(PLEDGE_TAKEOVER_COPY.beneficiaryNoneTitle);
    expect(empty).toHaveTextContent("This nomination is not accepting pledges yet.");
    expect(empty).toHaveTextContent(PLEDGE_TAKEOVER_COPY.beneficiaryNoneReason);
    expect(empty).toHaveTextContent(PLEDGE_TAKEOVER_COPY.beneficiaryUnaffected);
    // No receipt and no cause card claim a recipient.
    expect(screen.queryByTestId("pledge-receipt")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-beneficiary")).not.toBeInTheDocument();
  });
});

/**
 * Who is pledging (AR-1), RENDERED.
 *
 * The step is where the vote's own fields now live, and two conditions govern this
 * screen that are deliberately NOT the same: the fields appear only when the flow holds
 * no identity, while the "pledging also casts your vote" sentence appears whenever
 * continuing will create one. A signed-in fan who has not voted sees the sentence and no
 * fields, and getting that pair wrong is how a vote gets cast without notice.
 */
describe("the identity fields (AR-1)", () => {
  const empty = { firstName: "", lastName: "", email: "" };
  const good = { firstName: "Jane", lastName: "Doe", email: "jane@example.com" };

  function renderWithIdentity(
    fields = empty,
    over: Partial<React.ComponentProps<typeof PledgeAmountStep>> = {}
  ) {
    const onFields = jest.fn();
    const utils = renderStep({
      amountCents: 2_500,
      castsVote: true,
      identity: { fields, onFields },
      ...over,
    });
    return { ...utils, onFields };
  }

  it("renders nothing about identity for a fan the flow already knows", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.queryByTestId("pledge-identity")).not.toBeInTheDocument();
  });

  /*
   * THE SIGNED-IN FAN, and what the step owes them INSTEAD of a form.
   *
   * The defect this pins: a fan already listed as a voter on the nomination they were
   * pledging to was shown three empty fields and then emailed a six-digit code to prove
   * the address they were signed in with. Nothing here is asked; one line states which
   * identity the pledge and its vote will be keyed to, which is the only thing those
   * fields ever established for someone who already has a session.
   */
  it("acknowledges a signed-in fan instead of asking, with no fields and no code step", () => {
    renderStep({
      amountCents: 2_500,
      signedInAs: { name: "Ankit Bhatia", email: "ankit@dlogos.xyz" },
    });

    expect(screen.getByTestId("pledge-identity-known")).toHaveTextContent(
      "Pledging as Ankit Bhatia (ankit@dlogos.xyz)."
    );
    expect(screen.queryByTestId("pledge-identity")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-identity-email")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-email-verification")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Digit 1" })).not.toBeInTheDocument();
    /* And the way forward is the ordinary one, not a code. */
    expect(screen.getByTestId("pledge-press")).toBeInTheDocument();
  });

  /* A session can carry an address and no name; naming the address twice would read as a
     rendering fault. */
  it("names the address alone when the session carries no name", () => {
    renderStep({ amountCents: 2_500, signedInAs: { name: "", email: "ankit@dlogos.xyz" } });
    expect(screen.getByTestId("pledge-identity-known")).toHaveTextContent(
      "Pledging as ankit@dlogos.xyz."
    );
  });

  /* Never both. The fields ARE the question; an acknowledgment beside them would be the
     step answering itself. */
  it("acknowledges nothing while it is still asking", () => {
    renderWithIdentity(empty, { signedInAs: { name: "Ankit Bhatia", email: "a@dlogos.xyz" } });
    expect(screen.getByTestId("pledge-identity")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-identity-known")).not.toBeInTheDocument();
  });

  /* An anonymous fan is not acknowledged as anybody: the step carries nothing here. */
  it("says nothing about identity for a visitor it does not know", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.queryByTestId("pledge-identity-known")).not.toBeInTheDocument();
  });

  it("asks for the three fields the vote form asks for", () => {
    renderWithIdentity();
    expect(screen.getByTestId("pledge-identity")).toBeInTheDocument();
    expect(screen.getByTestId("pledge-identity-firstName")).toBeInTheDocument();
    expect(screen.getByTestId("pledge-identity-lastName")).toBeInTheDocument();
    expect(screen.getByTestId("pledge-identity-email")).toBeInTheDocument();
  });

  /*
   * RESTATED (P6 item 19). This used to assert that a standalone note — "Continuing also
   * records your vote for this nomination before your card is saved." — rendered whenever
   * continuing would create a vote, including for a signed-in fan who types nothing.
   *
   * That note was removed on instruction, so the assertion is now the one thing that
   * removal could genuinely have cost: the vote's only consequence a fan can ACT on is how
   * their name is listed, and that is still stated, at the control that decides it. The
   * `castsVote` prop still drives it, so the two did not come out together by accident.
   */
  it("still ties the vote to the public-name choice when it asks for nothing", () => {
    renderStep({ amountCents: 2_500, castsVote: true });
    expect(screen.queryByTestId("pledge-identity")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-casts-vote")).not.toBeInTheDocument();
    expect(
      screen.getByText(/sets how your vote is listed on this nomination/i)
    ).toBeInTheDocument();
  });

  /* ONE toggle governs both writes, and it says so where the choice is made. */
  it("says the public-name choice covers the vote too, and only when a vote is cast", () => {
    const { unmount } = renderStep({ amountCents: 2_500, castsVote: true });
    expect(
      screen.getByText(/sets how your vote is listed on this nomination/i)
    ).toBeInTheDocument();
    unmount();

    renderStep({ amountCents: 2_500 });
    expect(
      screen.queryByText(/sets how your vote is listed on this nomination/i)
    ).not.toBeInTheDocument();
    // The vote exists: the line keeps its place and says the choice is the pledge's.
    expect(screen.getByTestId("pledge-public-voted")).toHaveTextContent(PLEDGE_TAKEOVER_COPY.publicToggleVotedNote);
  });

  /*
   * RESTATED (2026-10-07 review: first the email, then the card, and less text). While the
   * fan is unverified the pay column holds the fields and Send code is the only action:
   * there is no Pledge button to explain, so no sentence explaining it.
   */
  it("offers no Pledge button and no explanation until the email is verified", () => {
    const onContinue = jest.fn();
    renderWithIdentity(good, { onContinue, onSendCode: jest.fn() });
    expect(screen.queryByTestId("pledge-press")).not.toBeInTheDocument();
    expect(screen.queryByText(/name and email to/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: PLEDGE_TAKEOVER_COPY.sendCode })).toBeEnabled();
  });

  /* The amount still names itself when it is the thing missing. */
  it("names a missing amount", () => {
    renderWithIdentity(empty, { amountCents: null });
    expect(screen.getByText("Choose an amount to pledge.")).toBeInTheDocument();
  });

  it("sends the code once the fields are usable", () => {
    const onSendCode = jest.fn();
    renderWithIdentity(good, { onSendCode });
    fireEvent.click(screen.getByRole("button", { name: PLEDGE_TAKEOVER_COPY.sendCode }));
    expect(onSendCode).toHaveBeenCalledTimes(1);
  });

  /*
   * A DEAD BUTTON MUST NEVER BE A SILENT ONE, and Send code is not dead: pressed with
   * unusable fields it names what is missing on the fields themselves, and sends nothing.
   */
  it("names what is missing on the fields when Send code is pressed too early", () => {
    const onSendCode = jest.fn();
    renderWithIdentity({ ...good, email: "jane@example" }, { onSendCode });
    fireEvent.click(screen.getByRole("button", { name: PLEDGE_TAKEOVER_COPY.sendCode }));
    expect(onSendCode).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("reads 'Pledge $25' once the fan is verified or signed in", () => {
    renderStep({ amountCents: 2_500, signedInAs: { name: "Jane Doe", email: "jane@example.com" } });
    expect(screen.getByTestId("pledge-press")).toHaveTextContent("Pledge $25");
    expect(screen.getByTestId("pledge-press")).toBeEnabled();
  });

  /*
   * ERRORS AFTER A FIELD IS LEFT, never while it is being typed into. The validator runs
   * on every keystroke to decide whether Continue is live, and rendering its answer as
   * you type tells someone three characters into an address that it is invalid.
   */
  it("says nothing about a field nobody has left yet", () => {
    renderWithIdentity({ firstName: "", lastName: "", email: "jan" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("names the problem once the field is left", () => {
    renderWithIdentity({ ...good, email: "jane@example" });
    fireEvent.blur(screen.getByTestId("pledge-identity-email"));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid email address/i);
    expect(screen.getByTestId("pledge-identity-email")).toHaveAttribute("aria-invalid", "true");
  });

  it("tells an empty address apart from a malformed one", () => {
    renderWithIdentity({ ...good, email: "" });
    fireEvent.blur(screen.getByTestId("pledge-identity-email"));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter your email address/i);
  });

  it("hands every keystroke back to the flow, which holds the fields", () => {
    const { onFields } = renderWithIdentity(empty);
    fireEvent.change(screen.getByTestId("pledge-identity-firstName"), {
      target: { value: "Jane" },
    });
    expect(onFields).toHaveBeenCalledWith({ firstName: "Jane", lastName: "", email: "" });
  });

  /*
   * The vote write's refusal is stated where the button was pressed, and both forward
   * controls hold while it is in flight: the vote is the identity the pledge is keyed to,
   * so this is not a side effect that can be carried past.
   */
  it("states a failed vote write and holds the controls while one is running", () => {
    const { unmount } = renderWithIdentity(good, {
      commitError: "We could not record your vote, so nothing was pledged.",
    });
    expect(screen.getByTestId("pledge-vote-error")).toHaveTextContent(/nothing was pledged/i);
    unmount();

    renderStep({ amountCents: 2_500, signedInAs: { name: "Jane Doe", email: "jane@example.com" }, committing: true });
    expect(screen.getByRole("button", { name: /recording your vote/i })).toBeDisabled();
    // "Back" (P6 item 27): the leave control says leaving, not "continue without".
    expect(screen.getByRole("link", { name: /^back$/i })).toHaveAttribute("aria-disabled", "true");
  });
});

describe("email verification is inline (B3)", () => {
  const good = { firstName: "Jane", lastName: "Doe", email: "jane@example.com" };

  function renderVerification(
    over: Partial<NonNullable<React.ComponentProps<typeof PledgeAmountStep>["verification"]>> = {}
  ) {
    const onComplete = jest.fn();
    const onBack = jest.fn();
    const utils = renderStep({
      amountCents: 2_500,
      castsVote: true,
      identity: { fields: good, onFields: jest.fn() },
      onSendCode: jest.fn(),
      cardSlot: <div data-testid="card-slot" />,
      verification: {
        email: "jane@example.com",
        isLoading: false,
        error: null,
        onComplete,
        onBack,
        ...over,
      },
    });
    return { ...utils, onComplete, onBack };
  }

  /*
   * RESTATED (2026-10-07, B3). Verification used to take the whole step over, which
   * unmounted the card form with it. The code now renders under the email, and the rest
   * of the step, the card fields included, stays where it is.
   */
  it("renders the code under the email and keeps the rest of the step", () => {
    const { onComplete } = renderVerification();
    const panel = screen.getByTestId("pledge-email-verification");
    expect(within(screen.getByTestId("pledge-identity")).getByTestId("pledge-email-verification")).toBe(panel);
    expect(panel).toHaveTextContent("We sent a 6-digit code to");
    expect(panel).toHaveTextContent("jane@example.com");

    expect(screen.getByRole("radiogroup", { name: "Pledge amount" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: PLEDGE_TAKEOVER_COPY.sendCode })).not.toBeInTheDocument();

    fireEvent.paste(screen.getByRole("textbox", { name: "Digit 1" }), {
      clipboardData: { getData: () => "123456" },
    });
    expect(onComplete).toHaveBeenCalledWith("123456");
  });

  it("offers no Pledge button while the code is outstanding", () => {
    renderVerification();
    expect(screen.queryByTestId("pledge-press")).not.toBeInTheDocument();
  });

  it("puts the caret in the first code box", () => {
    renderVerification();
    expect(screen.getByRole("textbox", { name: "Digit 1" })).toHaveFocus();
  });

  it("shows verification failures and lets the fan change the address", () => {
    const { onBack } = renderVerification({ error: "That code has expired." });
    expect(screen.getByRole("alert")).toHaveTextContent("That code has expired.");
    fireEvent.click(screen.getByRole("button", { name: /change email/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  /*
   * While the code is checked (the OTP exchange, then the vote this pledge is keyed to),
   * a second code cannot be submitted and the address cannot be reopened. The step stays
   * on screen, so the card form a fan has typed survives the check.
   */
  it("holds the code and the address while the code is checked, without leaving the step", () => {
    renderVerification({ isLoading: true });
    screen.getAllByRole("textbox", { name: /Digit/ }).forEach((box) => expect(box).toBeDisabled());
    expect(screen.getByRole("button", { name: /change email/i })).toBeDisabled();
    expect(screen.getByRole("radiogroup", { name: "Pledge amount" })).toBeInTheDocument();
  });

  /*
   * FIRST THE EMAIL, THEN THE CARD (2026-10-07 review). An unverified fan's pay column
   * holds "Who is pledging" in place of the card form, so the order is plain: verify,
   * and the card appears where the fields were.
   */
  it("puts Who is pledging in the pay column instead of the card until the email is verified", () => {
    renderVerification();
    const column = screen.getByTestId("pledge-pay-column");
    expect(within(column).getByTestId("pledge-identity")).toBeInTheDocument();
    expect(screen.queryByTestId("card-slot")).not.toBeInTheDocument();
  });

  it("shows the card in the pay column once the fan is known", () => {
    renderStep({
      amountCents: 2_500,
      signedInAs: { name: "Jane Doe", email: "jane@example.com" },
      cardSlot: <div data-testid="card-slot" />,
    });
    const column = screen.getByTestId("pledge-pay-column");
    expect(within(column).getByTestId("card-slot")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-identity")).not.toBeInTheDocument();
  });
});

/**
 * ONE TOGGLE, TWO WRITES — and the two writes happen at different moments.
 *
 * The vote is written when the fan continues; the pledge when they confirm. Once payment
 * review starts, the public-name choice is frozen so going back cannot silently introduce
 * a second vote mutation. The pledge reuses the exact choice the verified vote persisted.
 */
describe("the public-name choice, once the vote is written", () => {
  it("stays live while the vote has not been written", () => {
    renderStep({ amountCents: 2_500, castsVote: true });
    expect(screen.getByTestId("pledge-public-toggle")).toBeEnabled();
    expect(screen.queryByTestId("pledge-public-locked")).not.toBeInTheDocument();
  });

  it("freezes with a sentence once it has", () => {
    renderStep({ amountCents: 2_500, castsVote: false, publicChoiceLocked: true });
    expect(screen.getByTestId("pledge-public-toggle")).toBeDisabled();
    expect(screen.getByTestId("pledge-public-locked")).toHaveTextContent(
      /your vote was recorded with this public-name choice/i
    );
  });
});

/*
 * THE ONE SCREEN (2026-10-07, D6). The pay step is gone: the card fields and the terms the
 * press affirms sit on the amount step, and the button names the amount. These replace the
 * pay step's failure-claim tests, whose subject (a prepared form with nothing to affirm, a
 * prepare in flight) no longer exists before the press.
 */
describe("the card and the press are on the step", () => {
  const beneficiaryOption = {
    assignment_id: "assign-1",
    set_by_role: "admin",
    organization: { id: "org-1", name: "Girls Who Code", ein: "45-1234567" },
  } as unknown as Parameters<typeof PledgeCardFields>[0]["beneficiary"];

  it("names the amount on the press", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.getByTestId("pledge-press")).toHaveTextContent("Pledge $25");
  });

  it("says Pledge alone before there is an amount", () => {
    renderStep({ amountCents: null });
    expect(screen.getByTestId("pledge-press")).toHaveTextContent(/^Pledge$/);
  });

  it("holds the press until the card form has loaded", () => {
    renderStep({ amountCents: 2_500, cardReady: false });
    expect(screen.getByTestId("pledge-press")).toBeDisabled();
  });

  it("holds both controls and says so while the press runs", () => {
    renderStep({ amountCents: 2_500, submitting: true });
    expect(screen.getByTestId("pledge-press")).toBeDisabled();
    expect(screen.getByTestId("pledge-press")).toHaveTextContent(PLEDGE_TAKEOVER_COPY.paySubmitting);
    expect(screen.getByRole("link", { name: PLEDGE_TAKEOVER_COPY.exitWithoutPledging })).toHaveAttribute("aria-disabled", "true");
  });

  it("renders the card fields and the press's notice on the step", () => {
    renderStep({
      amountCents: 2_500,
      cardSlot: <div data-testid="card-slot" />,
      pressNotice: <div data-testid="press-notice" />,
    });
    expect(screen.getByTestId("card-slot")).toBeInTheDocument();
    expect(screen.getByTestId("press-notice")).toBeInTheDocument();
  });

  it("shows the hashed clauses before the press, with the window and no date", () => {
    render(<PledgeCardFields amountCents={2_500} beneficiary={beneficiaryOption} isPublic />);
    const terms = screen.getByTestId("pledge-terms-preview");
    expect(terms).toHaveTextContent(PLEDGE_CONSENT_CLAUSES.total(formatConsentMoney(2_500)));
    expect(terms).toHaveTextContent(PLEDGE_CHARGE_CONDITION_SHORT);
    expect(terms).toHaveTextContent("EIN 45-1234567");
    expect(terms.textContent ?? "").not.toMatch(/\b20\d{2}\b/);
    expect(screen.getByTestId("payment-element")).toBeInTheDocument();
  });

  it("puts the card, the charge line, the press and the processor in the pay column", () => {
    renderStep({ amountCents: 2_500, cardSlot: <div data-testid="card-slot" /> });
    const column = screen.getByTestId("pledge-pay-column");
    expect(within(column).getByTestId("card-slot")).toBeInTheDocument();
    expect(within(column).getByTestId("pledge-press")).toBeInTheDocument();
    const fine = within(column).getByTestId("pledge-fine-print");
    expect(fine).toHaveTextContent(PLEDGE_CHARGE_CONDITION_SHORT);
    expect(fine).toHaveTextContent(PLEDGE_TAKEOVER_COPY.payProcessor);
    expect(within(column).queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it("gives each terms section a heading and bulleted clauses", () => {
    render(<PledgeCardFields amountCents={2_500} beneficiary={beneficiaryOption} isPublic />);
    const terms = screen.getByTestId("pledge-terms-preview");
    const headings = within(terms).getAllByRole("heading", { level: 3 });
    expect(headings.map((h) => h.textContent)).toEqual([
      "Where the money goes",
      "When you are charged",
      "What dLogos is, and what it shares",
    ]);
    expect(within(terms).getAllByRole("listitem")).toHaveLength(9);
  });

  it("states no terms before there is an amount, and says why in the same panel", () => {
    render(<PledgeCardFields amountCents={null} beneficiary={beneficiaryOption} isPublic />);
    expect(screen.queryByTestId("pledge-terms-preview")).not.toBeInTheDocument();
    expect(screen.getByText(PLEDGE_TAKEOVER_COPY.payTerms)).toBeInTheDocument();
    expect(screen.getByText(PLEDGE_TAKEOVER_COPY.payTermsNeedAmount)).toBeInTheDocument();
  });

  it("keeps the terms panel for a nomination with no beneficiary, saying the terms wait on one", () => {
    render(<PledgeCardFields amountCents={2_500} beneficiary={null} isPublic />);
    expect(screen.queryByTestId("pledge-terms-preview")).not.toBeInTheDocument();
    expect(screen.getByText(PLEDGE_TAKEOVER_COPY.payTermsNeedBeneficiary)).toBeInTheDocument();
  });
});

/* Items 10, 12 and 13 of the 2026-10-07 round: GoFundMe's inverse choice, said plainly. */
describe("the name choice reads as an opt-out", () => {
  it("offers 'Don't show my name', unchecked for a public pledge", () => {
    renderStep({ amountCents: 2_500, isPublic: true });
    const box = screen.getByTestId("pledge-public-toggle");
    expect(box).not.toBeChecked();
    expect(screen.getByText("Don't show my name")).toBeInTheDocument();
  });

  it("checking it makes the pledge private", () => {
    const onIsPublic = jest.fn();
    renderStep({ amountCents: 2_500, isPublic: true, onIsPublic });
    fireEvent.click(screen.getByTestId("pledge-public-toggle"));
    expect(onIsPublic).toHaveBeenCalledWith(false);
  });

  it("shows as checked for a private pledge, and unchecking makes it public", () => {
    const onIsPublic = jest.fn();
    renderStep({ amountCents: 2_500, isPublic: false, onIsPublic });
    const box = screen.getByTestId("pledge-public-toggle");
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(onIsPublic).toHaveBeenCalledWith(true);
  });

  it("explains the choice in a tooltip, not a paragraph", async () => {
    renderStep({ amountCents: 2_500, isPublic: true });
    expect(document.body.textContent).not.toMatch(/shared with Girls Who Code for its records/i);
    const trigger = screen.getByRole("button", { name: "About showing your name" });
    fireEvent.focus(trigger);
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.body.textContent).toMatch(/shared with Girls Who Code for its records/i);
  });
});

/* The journey's Pledge (C1): leaving it goes on to Shape, so the control says "Skip for now". */
describe("the journey's skip", () => {
  it("labels the leave control with the caller's label and links it to Shape", () => {
    const href = "/nominate/comment?podcast=dwarkesh&guest=demis-hassabis";
    renderStep({ amountCents: 2_500, exit: { href, label: "Skip for now" } });
    expect(screen.getByRole("link", { name: "Skip for now" })).toHaveAttribute("href", href);
    expect(screen.queryByRole("link", { name: /^back$/i })).not.toBeInTheDocument();
  });
});

/*
 * A PAY COLUMN TALLER THAN THE WINDOW MUST STILL REACH ITS PRESS (2026-10-07 e2e).
 *
 * Once the fan verifies, the card form mounts and the pay column outgrows a laptop window.
 * Plain `position: sticky; top: 24px` pins its TOP, so the Pledge button stayed below the
 * fold for good (measured: y=1145 in a 1000px window). The column publishes its height as
 * `--pay-h` and sticks at `min(24px, 100vh - height - 24px)`.
 */
describe("a pay column taller than the window", () => {
  let observed: Array<() => void> = [];
  const original = (window as unknown as { ResizeObserver: unknown }).ResizeObserver;
  beforeEach(() => {
    observed = [];
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      constructor(private cb: () => void) {}
      observe() {
        observed.push(this.cb);
      }
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = original;
  });

  it("publishes its height as --pay-h", () => {
    renderStep({ amountCents: 2500 });
    const column = screen.getByTestId("pledge-pay-column");
    Object.defineProperty(column, "offsetHeight", { configurable: true, value: 1300 });
    act(() => observed.forEach((cb) => cb()));
    expect(column.style.getPropertyValue("--pay-h")).toBe("1300px");
  });

  it("sticks at 24px only while it fits, so its bottom always comes into view", () => {
    const css = readFileSync(join(__dirname, "../nominate.module.css"), "utf8");
    const bodies = Array.from(css.matchAll(/\.pledgeColPay\s*\{([^}]*)\}/g)).map((m) => m[1]);
    const sticky = bodies.find((body) => /position:\s*sticky/.test(body));
    expect(sticky).toMatch(/top:\s*min\(24px,\s*calc\(100vh - var\(--pay-h, 0px\) - 24px\)\)/);
  });
});
