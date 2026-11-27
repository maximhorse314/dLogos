import { screen } from "@testing-library/react";
import { renderRally as renderRallyStep, type RallyInput } from "./rallyHarness";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";

/**
 * The live nominate flow's own rally step (the one behind nominate-flow-v2,
 * NOT the legacy engage modal's ChangeOrgRallyStep) never threaded the fan's
 * Comment-step text into `generateShareMessage` at all — no `comment` prop
 * existed on the rally step, so a fan's reason for voting silently never reached
 * the share message here, even after ChangeOrgRallyStep was fixed to do this.
 * See `RallyData.comment` (islands/RallyControls.tsx).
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

// ViewerProvider imports the viewer's Server Action module, whose session read awaits `connection()`; jsdom cannot load `next/server`.
jest.mock("next/server", () => ({ connection: async () => undefined }));
// The card asks the server for each image paged to (a Server Action): not under test here.
// The one share carousel, stubbed: the slides it is handed (by key) and the slide it shows.
jest.mock("@/app/_shared/share/ShareImageCarousel", () => ({
  ShareImageCarousel: ({ slides, index }: { slides: { key: string }[]; index?: number }) => (
    <div data-testid="rally-card" data-slides={slides.map((s) => s.key).join(",")} data-index={index} />
  ),
}));
jest.mock("next/navigation", () => jest.requireActual("./rallyMocks").navigationMock);
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({
  useShare: () => ({ share: jest.fn(), copied: false, canNativeShare: true }),
}));
function renderRally(over: Partial<RallyInput> = {}) {
  return renderRallyStep({ speaker, show, payoff, variant: "after-vote", ...over });
}

function messageBox(): HTMLTextAreaElement {
  return screen.getByLabelText("Edit your share message") as HTMLTextAreaElement;
}

describe("Rally — blends the voter's comment into the share message", () => {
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
