import { render, screen } from "@testing-library/react";
import { RallyStep } from "../Steps";
import type { Payoff } from "../logic";
import type { Show, Speaker } from "../data";

/**
 * The live nominate flow's own rally step (the one behind nominate-flow-v2,
 * NOT the legacy engage modal's ChangeOrgRallyStep) never threaded the fan's
 * Comment-step text into `generateShareMessage` at all — no `comment` prop
 * existed on RallyStep, so a fan's reason for voting silently never reached
 * the share message here, even after ChangeOrgRallyStep was fixed to do this.
 * See the `comment` prop's doc comment on RallyStep.
 */

const speaker = {
  key: "richardheartwin",
  name: "Richard Heart",
  shortName: "Richard",
  handle: "richardheartwin",
  slug: "richard-heart",
  imageUrl: "",
} as unknown as Speaker;

const show = {
  key: "jre",
  slug: "jre",
  id: "00000000-0000-4000-8000-000000000001",
  name: "The Joe Rogan Experience",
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
  return render(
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
}

function messageBox(): HTMLTextAreaElement {
  return screen.getByLabelText("Edit your share message") as HTMLTextAreaElement;
}

describe("RallyStep — blends the voter's comment into the share message", () => {
  it("splices a non-empty comment into the opening line", () => {
    renderRally({ comment: "he's the most based guy on crypto twitter" });
    expect(messageBox().value).toContain(
      "Just voted for @richardheartwin to appear on The Joe Rogan Experience — he's the most based guy on crypto twitter!",
    );
  });

  it("leaves the message unchanged with no comment (default null)", () => {
    renderRally();
    expect(messageBox().value).toContain("Just voted for @richardheartwin to appear on The Joe Rogan Experience!");
  });

  it("leaves the message unchanged for an empty-string comment (the un-visited Comment-step default)", () => {
    renderRally({ comment: "" });
    expect(messageBox().value).toContain("Just voted for @richardheartwin to appear on The Joe Rogan Experience!");
  });

  it("blends the comment for the share (rally-only) variant too", () => {
    renderRally({ variant: "share", comment: "long overdue" });
    expect(messageBox().value).toContain("long overdue");
  });
});
