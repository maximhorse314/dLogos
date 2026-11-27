/**
 * The picker's rail behaviour production's SelectRail has and the App Router
 * port missed:
 * - the "From the web" lane (ef3fc9dff): it leads the rail while it runs, the
 *   dLogos results sit under an "On dLogos" label, and a failed search says so
 *   rather than "nobody found";
 * - a rail the fan scrolls stops drifting for good (6d93160f2).
 */
import { fireEvent, render, screen } from "@testing-library/react";
import type { PickerRail } from "../islands/PickerStage";

process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true";

const IDLE = { people: [], searchId: "", loading: false, searched: false, failed: false, limited: false, notice: null };
const PERSON = { person_key: "chris-oliver-web", name: "Chris Oliver", image_url: "" };
const NOTICE = "Couldn't search the web right now.";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
// The picker's Server Actions (a list, a mark, the pair): the bare URL asks for none.
jest.mock("../../_lib/pickerActions", () => ({ loadPickerMarks: jest.fn(), loadPickerPair: jest.fn(), loadPickerRail: jest.fn() }));
jest.mock("../hooks/webSearch", () => ({
  useWebPeople: (query: string) =>
    !query
      ? IDLE
      : query === "outage"
        ? { ...IDLE, searched: true, failed: true, notice: NOTICE }
        : { ...IDLE, people: [PERSON], searchId: "search-42", searched: true },
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("../hooks/motion", () => {
  const flier = { flier: null, fly: (_a: unknown, _b: unknown, _c: unknown, done: () => void) => done() };
  return { SPARKS: [], useReducedMotion: () => true, useFlier: () => flier };
});

const { PickerStage } = require("../islands/PickerStage");

const EMPTY_RAIL: PickerRail = { tiles: null, items: [], hasMore: false, matchTexts: [] };
const NEAR_MISS: PickerRail = {
  tiles: <div data-testid="dlogos-tiles">Eric Adams</div>,
  items: [{ key: "eric-adams", name: "Eric Adams", src: "", initials: "EA" }],
  hasMore: false,
  matchTexts: [],
};

function renderStage(speakerRail: PickerRail = EMPTY_RAIL) {
  render(<PickerStage speakerRail={speakerRail} showRail={EMPTY_RAIL} teaser={[]} />);
}

const search = (value: string) => fireEvent.change(screen.getByLabelText("Search speakers"), { target: { value } });

describe("PickerStage web lane", () => {
  it("leads the rail, with the dLogos near-misses under an On dLogos label", async () => {
    renderStage(NEAR_MISS);
    search("chris oliver");

    const web = await screen.findByText("From the web");
    const local = screen.getByText("On dLogos");
    const tiles = screen.getByTestId("dlogos-tiles");
    expect(web.compareDocumentPosition(local) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(local.compareDocumentPosition(tiles) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pick Chris Oliver from the web" })).toBeInTheDocument();
  });

  it("has no On dLogos label when there are no dLogos tiles", async () => {
    renderStage();
    search("chris oliver");
    await screen.findByText("From the web");
    expect(screen.queryByText("On dLogos")).toBeNull();
  });

  it("says a failed search failed, never that nobody was found", async () => {
    renderStage();
    search("outage");
    expect(await screen.findByRole("status")).toHaveTextContent(NOTICE);
    expect(screen.queryByText(/Nobody found/)).toBeNull();
  });

  it("is absent until a search runs", () => {
    renderStage(NEAR_MISS);
    expect(screen.queryByText("From the web")).toBeNull();
    expect(screen.queryByText("On dLogos")).toBeNull();
  });
});

describe("PickerStage rail scroll", () => {
  it("turns a scrolled rail into a still list, and keeps it that way", () => {
    renderStage(NEAR_MISS);
    const body = screen.getByTestId("dlogos-tiles").parentElement as HTMLElement;
    expect(body).not.toHaveClass("railBodyStill");

    fireEvent.scroll(body);
    expect(body).toHaveClass("railBodyStill");
    fireEvent.scroll(body);
    expect(body).toHaveClass("railBodyStill");
  });
});
