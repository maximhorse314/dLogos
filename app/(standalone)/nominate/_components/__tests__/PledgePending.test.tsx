/**
 * The pledge card before its data (`PledgeAmountStep` with `pending`): the frame's first paint,
 * built at deploy. ONE card: the live component, every control disabled and pulsing
 * (`pendingProps`), every text that names or counts data in a `TextBone`'s invisible span, the
 * identity block `PledgeIdentityBlock` pending. CSS modules map to their keys under jest, so
 * `s.pending` is the class `pending`.
 */
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { RecentPledgePulse } from "../islands/PledgePending";
import { PledgeAmountStep } from "../islands/PledgeSteps";
import { PLEDGE_TAKEOVER_COPY as COPY, pledgeTitlePairs } from "@/lib/nominate/pledgeLogic";

/* The step's lazy parts (`pledgeLazy.tsx`, `next/dynamic`); nothing here renders them, synchronous for safety. */
jest.mock("../islands/pledgeLazy", () => ({
  PledgeCardForm: () => null,
  PledgeProgress: () => null,
  PledgeCelebration: () => null,
  preloadPledgeCelebration: () => undefined,
  RecentPledgeLine: () => null,
  FeeTooltip: () => null,
  NameChoiceTooltip: () => null,
}));

/* The reference pair the frame's realistic texts come from (`PledgePending.tsx`). */
const DATA_TEXTS = ["Demis Hassabis", "Lex Fridman Podcast", "Girls Who Code", "Electronic Frontier Foundation", "Emma S.", "Ankit Bhatia", "ankit.bhatia@example.com", "$1,425", "$23.75", "$25.00", "$1.25", "$100"];

const noop = () => {};

function renderPending() {
  return render(
    <PledgeAmountStep
      pending
      speaker={null}
      show={null}
      beneficiaryState={{ status: "loading" }}
      amountCents={null}
      onAmount={noop}
      isPublic
      onIsPublic={noop}
      identity={{ fields: { firstName: "", lastName: "", email: "" }, onFields: noop }}
      onSendCode={noop}
      chip={<div data-testid="chip-slot" />}
      recent={<RecentPledgePulse />}
      onContinue={noop}
      exit={null}
    />,
  );
}

describe("the pledge card before its data", () => {
  it("renders the frame busy, with the frame's slots in place", () => {
    renderPending();
    const wrap = screen.getByLabelText("Loading this step");
    expect(wrap).toHaveAttribute("aria-busy", "true");
    expect(within(wrap).getByTestId("chip-slot")).toBeInTheDocument();
    expect(screen.queryByTestId("pledge-press")).toBeNull();
    // No amount note, no beneficiary notice: the frame states nothing about data it lacks.
    expect(screen.queryByText(COPY.amountEmpty)).toBeNull();
    expect(screen.queryByTestId("beneficiary-loading")).toBeNull();
  });

  it("reserves the cause and the receipt in one slot, and the toggle's note", () => {
    const { container } = renderPending();
    const slot = container.querySelector(".pledgeBenSlot");
    expect(slot?.querySelector(".pledgeBeneficiary")).not.toBeNull();
    expect(slot?.querySelector(".pledgeReceipt")).not.toBeNull();
    expect(screen.getByText(COPY.publicToggleVoteNote)).toBeInTheDocument();
  });

  it("renders every control disabled, busy and pulsing", () => {
    const { container } = renderPending();
    const controls = Array.from(container.querySelectorAll<HTMLButtonElement | HTMLInputElement>("button, input"));
    // Tiles, custom amount, public toggle, three identity fields, Send code, the signed-in press.
    expect(controls.length).toBeGreaterThanOrEqual(8);
    for (const control of controls) {
      expect(control).toBeDisabled();
      expect(control).toHaveAttribute("aria-busy", "true");
      expect(control).toHaveClass("pending");
    }
    // The way out, before its href is known: its box, aria-disabled and pulsing.
    const exits = Array.from(container.querySelectorAll("span[aria-disabled='true']"));
    expect(exits.length).toBeGreaterThan(0);
    for (const exit of exits) expect(exit).toHaveClass("pending");
  });

  it("disables every amount tile and the custom amount", () => {
    renderPending();
    const tiles = within(screen.getByRole("radiogroup", { name: "Pledge amount" })).getAllByRole("radio", { hidden: true });
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) {
      expect(tile).toBeDisabled();
      expect(tile).toHaveAttribute("aria-busy", "true");
    }
    expect(screen.getByLabelText(COPY.amountCustomFieldLabel)).toBeDisabled();
  });

  it("holds every fixed title in the title stack, the first as the heading", () => {
    const { container } = renderPending();
    const titles = pledgeTitlePairs({
      totalCents: 142_500,
      backers: 7,
      guestName: "Demis Hassabis",
      showName: "Lex Fridman Podcast",
      beneficiaryName: "Girls Who Code",
      amountCents: 2_500,
      earmarkCents: 2_375,
    }).map((pair) => pair.title);
    expect(titles).toHaveLength(5);
    const stack = container.querySelector(".pledgeTitleStack");
    expect(stack).not.toBeNull();
    const layers = Array.from(stack!.querySelectorAll(".pledgeTitleLayer"));
    expect(layers.map((layer) => layer.querySelector(".stepTitlePledge")?.textContent)).toEqual(titles);
    expect(screen.getByRole("heading", { level: 1, name: "Make a pledge" })).toHaveTextContent(titles[0]);
  });

  it("shows no data text outside TextBone's invisible spans", () => {
    const { container } = renderPending();
    const visible = container.cloneNode(true) as HTMLElement;
    const bones = visible.querySelectorAll("span.invisible");
    expect(bones.length).toBeGreaterThan(0);
    bones.forEach((bone) => bone.remove());
    const text = visible.textContent ?? "";
    for (const data of DATA_TEXTS) expect(text).not.toContain(data);
  });

  it("renders the identity block as PledgeIdentityBlock, pending", () => {
    renderPending();
    const block = screen.getByTestId("pledge-identity");
    expect(within(block).getByText(COPY.identityHeading)).toBeInTheDocument();
    for (const key of ["firstName", "lastName", "email"]) {
      const input = within(block).getByTestId(`pledge-identity-${key}`);
      expect(input).toBeDisabled();
      expect(input).toHaveAttribute("aria-busy", "true");
      expect(input).toHaveClass("pending");
    }
    const sendCode = within(block).getByRole("button", { name: COPY.sendCode });
    expect(sendCode).toBeDisabled();
    expect(sendCode).toHaveAttribute("aria-busy", "true");
  });
});
