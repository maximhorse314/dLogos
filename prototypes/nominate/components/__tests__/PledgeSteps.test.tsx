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
import { render, screen, fireEvent, within, act, waitFor } from "@testing-library/react";
import { PledgeAmountStep, PledgePayStep } from "../PledgeSteps";
import { PLEDGE_TAKEOVER_COPY } from "../pledgeLogic";
import { PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import { buildPledgeConsentText, formatConsentMoney } from "@/lib/pledging/shared";
import type { Show, Speaker } from "../data";
import type { NominationBeneficiaryState } from "@/components/podcast/pledging/useNominationBeneficiary";

jest.mock("@stripe/react-stripe-js", () => ({
  PaymentElement: () => <div data-testid="payment-element" />,
  useStripe: () => null,
  useElements: () => null,
}));

jest.mock("../PairChip", () => ({
  PairChip: () => <div data-testid="pair-chip" />,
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
      onExit={jest.fn()}
      {...over}
    />
  );
  return { ...utils, onAmount };
}

/*
 * SCOPED TO THE AMOUNT GROUP. The step carries a second radiogroup (the cadence), so an
 * unscoped `getAllByRole("radio")` counts options from both and the preset assertions
 * silently measure the wrong thing.
 */
function amountOptions(): HTMLElement[] {
  return within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio");
}

describe("the amount presets are a real radiogroup (I7)", () => {
  it("renders the podcast's own configured presets, not a default ladder", () => {
    renderStep({ configuredPresets: [2_000, 4_000] });
    const options = amountOptions();
    // Two presets plus the custom option.
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent("$20");
    expect(options[1]).toHaveTextContent("$40");
    expect(options[2]).toHaveTextContent("Custom amount");
  });

  it("falls back to the shipped flow's amounts when the podcast configures none", () => {
    renderStep();
    expect(amountOptions()).toHaveLength(7); // six presets + custom
  });

  /*
   * ONE Tab stop for the whole group, which is what makes it a radiogroup rather than
   * seven separate stops. With nothing chosen it falls on the first option, or the group
   * would be unreachable by keyboard on first paint.
   */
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

  it("selects with the arrow keys, and wraps", () => {
    const { onAmount } = renderStep({ configuredPresets: [2_000, 4_000], amountCents: 2_000 });
    const group = screen.getByRole("radiogroup", { name: "Pledge amount" });

    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(onAmount).toHaveBeenLastCalledWith(4_000);

    // From the first option, ArrowLeft wraps to the LAST option, which is Custom — and
    // choosing Custom clears the amount, because nothing has been typed yet.
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(onAmount).toHaveBeenLastCalledWith(null);
  });

  it("ignores keys that are not the group's own", () => {
    const { onAmount } = renderStep({ configuredPresets: [2_000, 4_000], amountCents: 2_000 });
    fireEvent.keyDown(screen.getByRole("radiogroup", { name: "Pledge amount" }), { key: "Tab" });
    expect(onAmount).not.toHaveBeenCalled();
  });
});

/*
 * WIP, AND SAID SO ON THE SCREEN. Only the one-time pledge exists — there is no
 * subscription column, no Stripe subscription and no renewal job — so the monthly option
 * is shown unavailable rather than shown working. These tests are what keep "shown" from
 * quietly becoming "selectable" before the backend arrives.
 */
describe("the cadence pair (WIP)", () => {
  it("offers both, and only one of them for real", () => {
    renderStep();
    const options = within(screen.getByRole("radiogroup", { name: "How often" })).getAllByRole(
      "radio"
    );
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent("One-time pledge");
    expect(options[1]).toHaveTextContent("Monthly pledge");
  });

  it("holds the one-time option checked and the monthly one unavailable", () => {
    renderStep();
    expect(screen.getByTestId("pledge-cadence-once")).toHaveAttribute("aria-checked", "true");

    const monthly = screen.getByTestId("pledge-cadence-monthly");
    expect(monthly).toHaveAttribute("aria-checked", "false");
    expect(monthly).toBeDisabled();
  });

  /* The badge is styling; the sentence is the fact. A fan must not need the colour. */
  it("states in words that monthly is not live", () => {
    renderStep();
    expect(
      screen.getByText("Monthly pledges are not live yet. Every pledge today is one-time.")
    ).toBeInTheDocument();
  });

  /*
   * Clicking it must not change what is pledged. A selection that reached the commit
   * would let a fan ask for a recurring charge and receive a single one.
   */
  it("cannot be selected into a monthly pledge", () => {
    const { onAmount } = renderStep({ amountCents: 2_500 });
    fireEvent.click(screen.getByTestId("pledge-cadence-monthly"));
    expect(screen.getByTestId("pledge-cadence-monthly")).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("pledge-cadence-once")).toHaveAttribute("aria-checked", "true");
    expect(onAmount).not.toHaveBeenCalled();
  });
});

describe("the custom amount is an option plus a field (minor 6)", () => {
  it("is a radio until chosen, and never a text box wearing a radio role", () => {
    renderStep();
    const custom = screen.getByRole("radio", { name: "Custom amount" });
    expect(custom.tagName).toBe("BUTTON");
    expect(screen.queryByTestId("pledge-custom-amount")).not.toBeInTheDocument();
  });

  it("reveals a separately labelled field once chosen, outside the group", () => {
    renderStep();
    fireEvent.click(screen.getByRole("radio", { name: "Custom amount" }));

    const field = screen.getByTestId("pledge-custom-amount");
    expect(field.tagName).toBe("INPUT");
    // It is a text box, not a radio: the option carries the selection, the field the value.
    expect(field).not.toHaveAttribute("role", "radio");
    expect(screen.getByRole("radiogroup", { name: "Pledge amount" })).not.toContainElement(field);
    expect(screen.getByRole("radio", { name: "Custom amount" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  it("reads a typed amount in dollars", () => {
    const { onAmount } = renderStep();
    fireEvent.click(screen.getByRole("radio", { name: "Custom amount" }));
    fireEvent.change(screen.getByTestId("pledge-custom-amount"), { target: { value: "42" } });
    expect(onAmount).toHaveBeenLastCalledWith(4_200);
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
    // What the card is FOR still stands: the organization and what it receives.
    expect(card).toHaveTextContent("Girls Who Code");
    expect(card).toHaveTextContent("Closing the gender gap in tech.");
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
  it("states the charge condition and what happens if the episode never lands", () => {
    renderStep({ amountCents: 2_500 });
    expect(screen.getByTestId("pledge-charge-condition")).toHaveTextContent(
      "Charged only if Demis Hassabis's episode on Dwarkesh Podcast is published. If it doesn't happen, you pay nothing."
    );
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
  });

  it("names the total and the count once they are known", () => {
    renderStep({ stats: { totalAmountCents: 5_000, uniqueBackers: 3 } });
    expect(screen.getByText("$50 from 3 backers so far.")).toBeInTheDocument();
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
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("Chosen by dLogos");
    expect(screen.getByTestId("pledge-beneficiary")).not.toHaveTextContent("Chosen by the show");
  });

  it("says chosen-by-the-show only when the podcaster set it", () => {
    renderStep({
      beneficiaryState: {
        ...beneficiaryReady,
        beneficiary: { ...beneficiaryReady.beneficiary, set_by_role: "podcaster" },
      } as NominationBeneficiaryState,
    });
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
    expect(logo.getAttribute("src")).toBe("https://res.cloudinary.com/every-org/image/upload/logo.png");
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
    fireEvent.error(screen.getByRole("img", { name: "Girls Who Code logo" }));
    expect(screen.queryByRole("img", { name: /Girls Who Code logo/i })).not.toBeInTheDocument();
    expect(screen.getByTestId("pledge-beneficiary")).toHaveTextContent("GW");
  });

  it("keeps the mission visible beside the exact earmark", () => {
    renderStep({ amountCents: 2_500 });
    const card = screen.getByTestId("pledge-beneficiary");
    expect(card).toHaveTextContent("Closing the gender gap in tech.");
    expect(card).toHaveTextContent("Girls Who Code receives $23.75");
  });

  /*
   * The gate is the beneficiary, not only the amount: D4 puts it inside the hashed
   * consent, so a pledge cannot be prepared without one, and an amount-only gate would
   * land the fan on a payment step with no form and nothing explaining it.
   */
  it("holds Continue until both an amount and a beneficiary exist", () => {
    const { unmount } = renderStep({ amountCents: 2_500 });
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeEnabled();
    unmount();

    renderStep({
      amountCents: 2_500,
      beneficiaryState: { status: "unconfigured", message: "Not accepting pledges yet." },
    });
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeDisabled();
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
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeInTheDocument();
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
  });

  /*
   * A DEAD BUTTON MUST NEVER BE A SILENT ONE. The fields validate on blur, so an
   * untouched blank name carries no error of its own; with an amount already chosen the
   * amount note has nothing to say either, and the fan was left pressing a control that
   * refused without a reason.
   */
  it("says what is missing when an amount is chosen and the fields are not", () => {
    renderWithIdentity(empty);
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeDisabled();
    expect(screen.getByText("Add your name and email to continue.")).toBeInTheDocument();
    expect(screen.queryByText("Choose an amount to continue.")).not.toBeInTheDocument();
  });

  /* The amount is the earlier gate, so it is the one named while both are unmet. */
  it("names the amount first when neither is chosen", () => {
    renderWithIdentity(empty, { amountCents: null });
    expect(screen.getByText("Choose an amount to continue.")).toBeInTheDocument();
    expect(screen.queryByText("Add your name and email to continue.")).not.toBeInTheDocument();
  });

  it("says nothing about either once both are usable", () => {
    renderWithIdentity(good);
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeEnabled();
    expect(screen.queryByText("Add your name and email to continue.")).not.toBeInTheDocument();
    expect(screen.queryByText("Choose an amount to continue.")).not.toBeInTheDocument();
  });

  it("holds Continue until the fields are usable", () => {
    const { unmount } = renderWithIdentity(empty);
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeDisabled();
    unmount();

    renderWithIdentity(good);
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeEnabled();
  });

  it("holds Continue on an address that is only nearly an address", () => {
    renderWithIdentity({ ...good, email: "jane@example" });
    expect(screen.getByRole("button", { name: /continue to payment/i })).toBeDisabled();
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

    renderWithIdentity(good, { committing: true });
    expect(screen.getByRole("button", { name: /recording your vote/i })).toBeDisabled();
    // "Back" (P6 item 27): the leave control says leaving, not "continue without".
    expect(screen.getByRole("button", { name: /^back$/i })).toBeDisabled();
  });
});

describe("email verification before payment", () => {
  function renderVerification(
    over: Partial<NonNullable<React.ComponentProps<typeof PledgeAmountStep>["verification"]>> = {}
  ) {
    const onComplete = jest.fn();
    const onBack = jest.fn();
    const utils = renderStep({
      amountCents: 2_500,
      castsVote: true,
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
   * RESTATED (P6 item 24). This used to assert that a Continue button rendered DISABLED and
   * labelled "Waiting for verification" while a code was outstanding, with the OTP boxes as
   * one more block inside a long form.
   *
   * Verification is the whole step now, so the assertion inverts: the forward control is
   * ABSENT rather than present-and-refusing, and it is the absence that is load-bearing —
   * a disabled primary is a control the screen is offering and declining at the same time.
   * The flow clears `verification` on success, which is what brings Continue back.
   */
  it("takes the step over, states where the code went, and offers no Continue", () => {
    const { onComplete } = renderVerification();
    const panel = screen.getByTestId("pledge-email-verification");

    expect(panel).toHaveTextContent("We sent a 6-digit code to");
    expect(panel).toHaveTextContent("jane@example.com");
    expect(panel).toHaveTextContent(/Continue to payment opens as soon as the code is verified/i);

    // Absent, not disabled — in either label it ever wore.
    expect(screen.queryByRole("button", { name: /continue to payment/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /waiting for verification/i })
    ).not.toBeInTheDocument();

    fireEvent.paste(screen.getByRole("textbox", { name: "Digit 1" }), {
      clipboardData: { getData: () => "123456" },
    });

    expect(onComplete).toHaveBeenCalledWith("123456");
  });

  /*
   * The step's own furniture is stood down with it. A fan looking for a code should not be
   * reading an amount ladder, a beneficiary card and a public-name toggle underneath it —
   * that is precisely the "small inline field" arrangement this replaced.
   */
  it("stands down the rest of the step while a code is outstanding", () => {
    renderVerification();
    expect(screen.queryByRole("radiogroup", { name: "Pledge amount" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-receipt")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-public-toggle")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-identity")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-identity-known")).not.toBeInTheDocument();
  });

  /* The code input is where the caret already is, so nobody has to hunt for the field. */
  it("puts the caret in the first code box", () => {
    renderVerification();
    expect(screen.getByRole("textbox", { name: "Digit 1" })).toHaveFocus();
  });

  /* The amount survives the takeover, so the checkpoint reads as part of this pledge. */
  it("restates the amount the fan already chose", () => {
    renderVerification();
    expect(screen.getByTestId("pledge-email-verification")).toHaveTextContent(
      "Your $25 pledge is waiting."
    );
  });

  it("shows verification failures and lets the fan change the address", () => {
    const { onBack } = renderVerification({ error: "That code has expired." });
    expect(screen.getByRole("alert")).toHaveTextContent("That code has expired.");

    fireEvent.click(screen.getByRole("button", { name: /change email/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  /*
   * RESTATED, NOT BENT (A1, 2026-08-19 founder round). This used to pin six
   * DISABLED code boxes while the exchange ran — the state the founder's QA
   * called dead, and which reads as a code that was rejected rather than one
   * being checked. The waiting panel takes the card instead.
   *
   * What the old assertion was actually protecting survives and is asserted
   * below: a fan cannot submit a second code, and cannot re-open the address
   * edit, while the write is in flight.
   */
  it("hands the card to the waiting panel while verifying", () => {
    renderVerification({ isLoading: true });
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    // No code boxes at all, so a second submission is impossible rather than
    // merely refused.
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /change email/i })).not.toBeInTheDocument();
    /*
     * NO CONTROLS AT ALL, not disabled ones — the same judgement the verification
     * step already makes about Continue while a code is outstanding. A disabled
     * primary is a promise the screen is not keeping.
     */
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("announces the wait once, and leaves the rotating line to sighted readers", () => {
    renderVerification({ isLoading: true });
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent("Registering your pledge. This takes a moment.");
    // The rotating mechanism line must never sit inside a live region: it would
    // re-announce every couple of seconds over the person it informs.
    expect(live).not.toContainElement(
      screen.getByText("Registering your pledge with Stripe.")
    );
    expect(screen.getByText("Registering your pledge with Stripe.")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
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

/**
 * A6: THE PAY STEP MAKES ONE CLAIM AT A TIME.
 *
 * The terms warning exists for one state — an intent is prepared and the server
 * sent no consent sentence with it, so the form would render over nothing to
 * affirm. `consentText === null` alone could not express that: a REFUSAL has no
 * consent sentence either, and its notice sits in the same payment slot, so every
 * refusal ALSO rendered "We could not load the terms for this pledge." on top of
 * the server's own explanation. That is what the founder photographed: two
 * unrelated failures stacked, neither making sense beside the other.
 */
describe("the pay step's failure claims", () => {
  const payProps = {
    speaker,
    show,
    beneficiary: null,
    amountCents: 2_500,
    consentText: null,
    expiresAt: null,
    error: null,
  };

  it("does not warn about terms when the slot holds a refusal", () => {
    render(
      <PledgePayStep
        {...payProps}
        preparing={false}
        prepared={false}
        paymentSlot={<div data-testid="pledge-refused">Pledging is paused.</div>}
      />
    );
    expect(screen.getByTestId("pledge-refused")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-no-consent")).not.toBeInTheDocument();
  });

  it("still warns when a prepared form has nothing to affirm", () => {
    render(
      <PledgePayStep
        {...payProps}
        preparing={false}
        prepared
        paymentSlot={<div data-testid="pledge-form">card form</div>}
      />
    );
    expect(screen.getByTestId("pledge-no-consent")).toBeInTheDocument();
  });

  /* While the prepare is running there is no claim to make at all: the whole card
     is the waiting panel. */
  it("shows the waiting panel instead of the body while preparing", () => {
    render(
      <PledgePayStep
        {...payProps}
        preparing
        prepared={false}
        paymentSlot={<div data-testid="pledge-form">card form</div>}
      />
    );
    expect(screen.getByTestId("pledge-registering")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-no-consent")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pledge-form")).not.toBeInTheDocument();
  });
});
