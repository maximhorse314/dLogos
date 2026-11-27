/**
 * Rally's frame before its data (`islands/RallyControls.tsx`): the controls that need the data are
 * rendered for real, disabled and pulsing, until `PublishStepData` hands it over; the tone chips
 * need none and work from first paint. Also the copy holes (`RallyCopy`) and the signed-out publish
 * (`PublishRallySignedOut`), which only a visitor the shell knows is signed out gets.
 */
import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { Payoff } from "@/lib/nominate/logic";
import type { Show, Speaker } from "@/lib/nominate/data";
import { PublishStepData, StepDataProvider } from "../islands/StepData";
import { PublishRallySignedOut, RallyActions, RallyControls, RallyCopy, RallyMessage, RallySharePrimary, RallyTones, type RallyData } from "../islands/RallyControls";
import { RallyAmountChoice } from "../islands/RallyParts";
import { rallyTestData } from "./rallyHarness";

let mockViewerStatus: "pending" | "in" | "out" = "out";
const mockPush = jest.fn();

jest.mock("@/app/_shared/share/ShareImageCarousel", () => ({ ShareImageCarousel: () => null }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush, replace: () => undefined, prefetch: () => undefined }) }));
jest.mock("@/app/_shared/share/useCatalystResearch", () => jest.requireActual("./rallyMocks").catalystResearchMock);
jest.mock("@/hooks/useShare", () => ({ useShare: () => ({ share: jest.fn(), copied: false, canNativeShare: false }) }));
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: mockViewerStatus, viewer: null }) }));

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

const payoff: Payoff = {
  kind: "join",
  headline: "Demis Hassabis on Dwarkesh Podcast",
  pill: "You'd be voter #21",
  line: "20 fans have already asked for this.",
  votes: 20,
  yourVote: 21,
  href: "/podcasts/dwarkesh/guests/demis-hassabis",
};

const DATA: RallyData = rallyTestData({ speaker, show, payoff, variant: "after-vote", deferLabel: "Done", backHref: "/nominate/comment", doneHref: "/nominate/done" });

/** The frame's controls, publishing `data` only when `published` (the facts hole resolving). */
function Frame({ published, followsViewer = false }: { published: boolean; followsViewer?: boolean }) {
  return (
    <StepDataProvider>
      {published && <PublishStepData data={DATA} />}
      <RallyControls>
        <h2 data-testid="title">
          <RallyCopy field="title" signedOut="SIGNED OUT TITLE" followsViewer={followsViewer} bone="BONE TITLE" />
        </h2>
        <RallyMessage />
        <RallyTones />
        <RallySharePrimary />
        <RallyActions />
      </RallyControls>
    </StepDataProvider>
  );
}

const textarea = () => screen.getByLabelText("Edit your share message");
const shareX = () => screen.getByRole("button", { name: "Share on X" });
/** Back: a disabled button while pending, then a link (`SiteLink`) once the data says where. */
const back = () => screen.queryByRole("button", { name: "Back" }) ?? screen.getByRole("link", { name: "Back" });
/** The quiet exit: the action row's last button (its label is a pulse while pending, so it has no name). */
const exit = () => {
  const buttons = Array.from(back().closest("div")!.querySelectorAll("button"));
  return buttons[buttons.length - 1];
};
const tone = (label: string) => within(screen.getByRole("group", { name: "Tone" })).getByRole("button", { name: label });

function expectPending(el: HTMLElement) {
  expect(el).toBeDisabled();
  expect(el).toHaveAttribute("aria-busy", "true");
}

function expectReady(el: HTMLElement) {
  expect(el).toBeEnabled();
  expect(el).not.toHaveAttribute("aria-busy");
}

beforeEach(() => {
  mockViewerStatus = "out";
  mockPush.mockReset();
});

describe("Rally's controls before the data", () => {
  it("renders the textarea, Share on X, Back and the exit disabled and busy", () => {
    render(<Frame published={false} />);
    expectPending(textarea());
    expect(textarea()).toHaveValue("");
    expectPending(shareX());
    expectPending(back());
    expectPending(exit());
  });

  it("draws the exit's label as a text pulse, not text", () => {
    render(<Frame published={false} />);
    const bone = exit().querySelector("[aria-hidden=true]");
    expect(bone).not.toBeNull();
    expect(bone).toHaveTextContent("Share later");
    expect(exit()).toHaveAccessibleName("");
  });

  it("clicking a pending control does nothing", () => {
    render(<Frame published={false} />);
    fireEvent.click(back());
    fireEvent.click(exit());
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("keeps the tone chips enabled (they need no data)", () => {
    render(<Frame published={false} />);
    for (const label of ["Casual", "Hype", "Thoughtful", "Rally"]) {
      expect(tone(label)).toBeEnabled();
      expect(tone(label)).not.toHaveAttribute("aria-busy");
    }
    expect(tone("Casual")).toHaveAttribute("aria-pressed", "true");
    expect(tone("Hype")).toHaveAttribute("aria-pressed", "false");
  });

  it("a tone pick before the data sets aria-pressed", () => {
    render(<Frame published={false} />);
    fireEvent.click(tone("Hype"));
    expect(tone("Hype")).toHaveAttribute("aria-pressed", "true");
    expect(tone("Casual")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("Rally's controls after PublishStepData", () => {
  it("enables everything, with the data's message and labels", () => {
    const { rerender } = render(<Frame published={false} />);
    rerender(<Frame published />);
    expectReady(textarea());
    expect((textarea() as HTMLTextAreaElement).value).toContain("Dwarkesh Podcast");
    expectReady(shareX());
    expectReady(back());
    expectReady(screen.getByRole("link", { name: "Done" }));
    for (const label of ["Casual", "Hype", "Thoughtful", "Rally"]) expect(tone(label)).toBeEnabled();
  });

  it("keeps a tone picked before the data", () => {
    const { rerender } = render(<Frame published={false} />);
    fireEvent.click(tone("Thoughtful"));
    rerender(<Frame published />);
    expect(tone("Thoughtful")).toHaveAttribute("aria-pressed", "true");
    expect(tone("Casual")).toHaveAttribute("aria-pressed", "false");
  });

  it("Back and the exit are links to the data's hrefs (nothing pushed by hand)", () => {
    render(<Frame published />);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/nominate/comment");
    expect(screen.getByRole("link", { name: "Done" })).toHaveAttribute("href", "/nominate/done");
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe("RallyCopy", () => {
  it("shows the signed-out text before the data", () => {
    render(<Frame published={false} />);
    expect(screen.getByTestId("title")).toHaveTextContent("SIGNED OUT TITLE");
    expect(screen.getByTestId("title").querySelector("[aria-hidden=true]")).toBeNull();
  });

  it("with followsViewer, also renders the pulse a hinted signed-in visitor sees instead", () => {
    render(<Frame published={false} followsViewer />);
    const title = screen.getByTestId("title");
    const spans = Array.from(title.children) as HTMLElement[];
    expect(spans).toHaveLength(2);
    const [text, pulse] = spans;
    expect(text).toHaveTextContent("SIGNED OUT TITLE");
    expect(text.className).toContain("[html[data-auth=in]_&]:hidden");
    expect(pulse.className).toContain("hidden");
    expect(pulse.className).toContain("[html[data-auth=in]_&]:inline");
    const bone = pulse.querySelector("[aria-hidden=true]");
    expect(bone).toHaveTextContent("BONE TITLE");
  });

  it("shows the data's copy once published, pulse or not", () => {
    const { rerender } = render(<Frame published={false} followsViewer />);
    rerender(<Frame published followsViewer />);
    const title = screen.getByTestId("title");
    expect(title).toHaveTextContent(DATA.copy.title);
    expect(title).not.toHaveTextContent("SIGNED OUT TITLE");
    expect(title.querySelector("[aria-hidden=true]")).toBeNull();
  });
});

describe("PublishRallySignedOut", () => {
  function SignedOutFrame() {
    return (
      <StepDataProvider>
        <PublishRallySignedOut data={DATA} />
        <RallyControls>
          <h2 data-testid="title">
            <RallyCopy field="title" signedOut="SIGNED OUT TITLE" followsViewer bone="BONE TITLE" />
          </h2>
          <RallySharePrimary />
        </RallyControls>
      </StepDataProvider>
    );
  }

  it("publishes for a visitor the shell knows is signed out", async () => {
    mockViewerStatus = "out";
    await act(async () => {
      render(<SignedOutFrame />);
    });
    expectReady(shareX());
    expect(screen.getByTestId("title")).toHaveTextContent(DATA.copy.title);
  });

  it.each(["in", "pending"] as const)("publishes nothing while the viewer is %s", async (status) => {
    mockViewerStatus = status;
    await act(async () => {
      render(<SignedOutFrame />);
    });
    expectPending(shareX());
    expect(screen.getByTestId("title")).toHaveTextContent("SIGNED OUT TITLE");
  });
});

/*
 * The amount choice arrives with the signed-in fan's own data. With their money in the URL
 * (`held`), its line is kept before the data, shown only under the signed-in hint (CSS); otherwise
 * nothing is reserved.
 */
describe("the amount choice before the data", () => {
  function Amount({ held }: { held?: boolean }) {
    return (
      <StepDataProvider>
        <RallyControls>
          <RallyAmountChoice held={held} />
        </RallyControls>
      </StepDataProvider>
    );
  }

  it("holds its line under the signed-in hint when the URL carries the fan's money", () => {
    const { container } = render(<Amount held />);
    const line = container.firstElementChild as HTMLElement;
    expect(line).toHaveAttribute("aria-hidden", "true");
    expect(line.className).toContain("[html[data-auth=in]_&]:block");
    expect(line.className).toContain("hidden");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("reserves nothing otherwise", () => {
    const { container } = render(<Amount />);
    expect(container).toBeEmptyDOMElement();
  });
});
