import { act, render, screen } from "@testing-library/react";

let pathname = "/nominate/comment";
let search = "podcast=jre&guest=naval";
jest.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(search),
}));

import { FlowRail, FlowRailProvider, PublishFlowRail } from "../islands/FlowRail";
import { parseFlowUrl, railKey, type RailFacts } from "../../_lib/state";

const keyOf = (path: "comment" | "rally", qs: string) => railKey(parseFlowUrl(new URLSearchParams(qs), path));
const facts: RailFacts = { entry: { kind: "nominate" }, guest: "naval", web: null, podcast: "jre" };

/** The rail suspends until a step publishes, so the first render is an awaited act. */
async function renderFlow(ui: React.ReactElement) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(ui);
  });
  return view;
}

function Flow({ publish }: { publish: React.ReactNode }) {
  return (
    <FlowRailProvider>
      <FlowRail />
      {publish}
    </FlowRailProvider>
  );
}

describe("FlowRail: the layout's rail, from the URL and the facts a step publishes", () => {
  beforeEach(() => {
    pathname = "/nominate/comment";
    search = "podcast=jre&guest=naval";
  });

  it("shows the skeleton until the step publishes, then the step's rail", async () => {
    const { rerender } = await renderFlow(<Flow publish={null} />);
    expect(screen.getByLabelText("Loading the steps")).toBeInTheDocument();
    await act(async () => rerender(<Flow publish={<PublishFlowRail railKey={keyOf("comment", search)} facts={facts} />} />));
    expect(await screen.findByRole("navigation", { name: "Progress" })).toBeInTheDocument();
    expect(screen.getByText("Shape").closest("[aria-current]")).toHaveAttribute("aria-current", "step");
  });

  it("redraws at once on the next step of the same entry and pair, with no new publish", async () => {
    const { rerender } = await renderFlow(<Flow publish={<PublishFlowRail railKey={keyOf("comment", search)} facts={facts} />} />);
    await screen.findByRole("navigation", { name: "Progress" });
    pathname = "/nominate/rally";
    search = "podcast=jre&guest=naval&sig=abc";
    rerender(<Flow publish={null} />);
    expect(screen.queryByLabelText("Loading the steps")).not.toBeInTheDocument();
    expect(screen.getByText("Rally").closest("[aria-current]")).toHaveAttribute("aria-current", "step");
  });

  it("keeps the skeleton when the step's model failed (null facts)", async () => {
    await renderFlow(<Flow publish={<PublishFlowRail railKey={keyOf("comment", search)} facts={null} />} />);
    await act(async () => undefined);
    expect(screen.getByLabelText("Loading the steps")).toBeInTheDocument();
  });
});
