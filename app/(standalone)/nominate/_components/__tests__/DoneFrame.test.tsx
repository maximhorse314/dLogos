jest.mock("../../_lib/data", () => ({ loadRecommendations: jest.fn() }));
jest.mock("../../_lib/viewerActions", () => ({ loadNominateViewerPart: jest.fn() }));
// ViewerSwap and GoToStep reach the session, which reads `next/server` since develop's session fix.
jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("../StepPage", () => ({ Hole: () => null, StepPairChip: () => null, stepOwnSignature: jest.fn() }));
jest.mock("../islands/lazy", () => ({ NextUpDeck: () => null }));

import { doneData } from "../frames/DoneFrame";
import type { PairModel } from "../Steps";
import { parseFlowUrl } from "../../_lib/state";

const model = (qs: string, speakerSlug: string | null) =>
  ({
    state: parseFlowUrl(new URLSearchParams(qs), "done"),
    speaker: { slug: speakerSlug },
    show: { slug: "jre" },
  }) as unknown as PairModel;

describe("doneData: the hrefs Done's exits wait for", () => {
  it("links the pair's nomination page by the speaker's slug, and the dashboard", () => {
    const data = doneData(model("podcast=jre&guest=saylor", "saylor"));
    expect(data.newsHref).toMatch(/^\/podcasts\/jre\/guests\/saylor/);
    expect(data.dashboardHref).toMatch(/^\//);
  });

  it("carries the flow's sign-up (`auth=`) out of the flow on both exits", () => {
    const data = doneData(model("podcast=jre&guest=saylor&auth=email", "saylor"));
    expect(data.newsHref).toContain("auth=email");
    expect(data.dashboardHref).toContain("auth=email");
  });

  it("has no news link for a pair whose speaker has no page (a web pick)", () => {
    expect(doneData(model("podcast=jre&ws=s1&wk=k&wn=Someone", null)).newsHref).toBeNull();
  });
});
