/**
 * The page's holes for the URL it was served for (`slots`, `PickerHoles.tsx`), passed through the
 * built picker into `PickerStage`: shown before the URL is known and then for the URL's own pair,
 * nothing asked for that pair while the page's answer (`PublishPickerAnswer`) is on its way or
 * once it is seeded, the stage's own Vote now taking over from the hole's once it knows the pair,
 * and the slots gone for good from the fan's first move off it.
 *
 * The reads cache (`pickerReads`) is module state shared by every test here, so each test names
 * its own slugs (the pair's reads are dropped on unmount, the marks' are not).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { PickerPair, PickerRail, PickerSlots } from "../islands/PickerStage";
import type { RailFacts } from "../../_lib/state";

/** While true, the stage's URL hole (`UrlSync`) suspends: the static HTML and hydration, before the URL is known. */
const mockUrl = { held: false, pending: new Promise<never>(() => undefined) };
const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => {
    if (mockUrl.held) throw mockUrl.pending;
    return new URLSearchParams(window.location.search);
  },
}));
const actions = { loadPickerMarks: jest.fn(), loadPickerPair: jest.fn(), loadPickerRail: jest.fn() };
jest.mock("../../_lib/pickerActions", () => ({
  loadPickerMarks: (...a: unknown[]) => actions.loadPickerMarks(...a),
  loadPickerPair: (...a: unknown[]) => actions.loadPickerPair(...a),
  loadPickerRail: (...a: unknown[]) => actions.loadPickerRail(...a),
}));
/** Every `facts` the stage published to the layout rail, in order. */
const published: (RailFacts | null)[] = [];
jest.mock("../islands/flowRailSlots", () => ({
  PublishFlowRail: ({ facts }: { facts: RailFacts | null }) => {
    published.push(facts);
    return null;
  },
}));
jest.mock("../hooks/webSearch", () => ({
  useWebPeople: () => ({ people: [], searchId: "", loading: false, searched: false, failed: false, limited: false, notice: null }),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("../hooks/motion", () => {
  const flier = { flier: null, fly: (_a: unknown, _b: unknown, _c: unknown, done: () => void) => done() };
  return { SPARKS: [], useReducedMotion: () => true, useFlier: () => flier };
});

const { PickerStage } = require("../islands/PickerStage");
const { PublishPickerAnswer } = require("../islands/PickerAnswer");

const mark = (key: string, name: string) => ({ key, name, src: "", initials: name.slice(0, 2).toUpperCase() });
const ERIC = mark("eric-adams", "Eric Adams");
const LEX = mark("lex", "Lex Fridman Podcast");
const HUBERMAN = mark("huberman", "Huberman Lab");

function builtRail(items: ReturnType<typeof mark>[]): PickerRail {
  return {
    tiles: (
      <div>
        {items.map((m) => (
          <button key={m.key} type="button" data-pick={m.key} data-pick-name={m.name} data-pick-src={m.src} data-pick-initials={m.initials}>
            <span data-art="">{m.initials}</span>
            {m.name}
          </button>
        ))}
      </div>
    ),
    items,
    hasMore: false,
    matchTexts: [],
  };
}

const SPEAKERS = builtRail([ERIC]);
const SHOWS = builtRail([LEX, HUBERMAN]);

const SLOT_IDS = ["slot-speaker-art", "slot-speaker-name", "slot-show-art", "slot-show-name", "slot-payoff", "slot-vote"] as const;
const SLOTS: PickerSlots = {
  speaker: { art: <span data-testid="slot-speaker-art" />, name: <span data-testid="slot-speaker-name" /> },
  show: { art: <span data-testid="slot-show-art" />, name: <span data-testid="slot-show-name" /> },
  payoff: <div data-testid="slot-payoff" />,
  vote: <div data-testid="slot-vote" />,
};

const factsFor = (guest: string | null, podcast: string | null): RailFacts => ({ entry: { kind: "nominate" }, guest, web: null, podcast });

const pairAnswer = (guest: string, podcast: string, pledgeOffered = false): PickerPair => ({
  marks: { speaker: mark(guest, `Guest ${guest}`), show: mark(podcast, `Show ${podcast}`) },
  payoff: null,
  fans: [],
  pledgeOffered,
  railFacts: factsFor(guest, podcast),
});

/** The page's answer for its URL, as `PickerHoles` publishes it beside the picker. */
async function publish(props: { pairQuery: string; guest: string | null; podcast: string | null; whole: boolean; answer: PickerPair | null }) {
  await act(async () => {
    render(<PublishPickerAnswer {...props} />);
  });
}

/** Opens the flow's picker, with the page's slots, on `/nominate?<query>` (an awaited render: applying the URL may suspend). */
async function openAt(query: string) {
  window.history.replaceState(null, "", query ? `/nominate?${query}` : "/nominate");
  await act(async () => {
    render(<PickerStage speakerRail={SPEAKERS} showRail={SHOWS} teaser={[]} slots={SLOTS} />);
  });
}

/** A few macrotask turns: any read the stage would start has started (and settled) by then. */
async function ticks(n = 3) {
  for (let i = 0; i < n; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const slotsShown = () => SLOT_IDS.filter((id) => screen.queryByTestId(id) !== null);
const speakerSocket = () => screen.getByRole("button", { name: /^Pick a speaker/ });
const showSocket = () => screen.getByRole("button", { name: /^Pick a show/ });

beforeEach(() => {
  jest.clearAllMocks();
  mockUrl.held = false;
  published.length = 0;
  actions.loadPickerRail.mockResolvedValue(null);
  actions.loadPickerPair.mockResolvedValue(null);
  actions.loadPickerMarks.mockResolvedValue(null);
});

afterEach(() => {
  jest.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("PickerStage slots", () => {
  it("before the URL is known: every slot (Vote now's too), the sockets' labels kept, nothing asked", async () => {
    mockUrl.held = true;
    await openAt("guest=fr-guest&podcast=fr-show");

    expect(slotsShown()).toEqual([...SLOT_IDS]);
    expect(speakerSocket()).toHaveAccessibleName("Pick a speaker");
    expect(within(speakerSocket()).getByText("Pick a speaker")).toBeInTheDocument();
    expect(within(showSocket()).getByText("Pick a show")).toBeInTheDocument();
    await ticks();
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(published).toEqual([]);
  });

  it("a URL naming nothing: the slots go once the URL applies, nothing asked", async () => {
    await openAt("");
    expect(slotsShown()).toEqual([]);
    await ticks();
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(actions.loadPickerRail).not.toHaveBeenCalled();
  });

  it("a URL pair answered before mount: the slots stay, nothing asked, the stage's own Vote now (to Pledge) replaces the hole's", async () => {
    const query = "podcast=sd-show&guest=sd-guest";
    const answer = pairAnswer("sd-guest", "sd-show", true);
    await publish({ pairQuery: query, guest: "sd-guest", podcast: "sd-show", whole: true, answer });
    await openAt("guest=sd-guest&podcast=sd-show");
    await ticks();

    expect(slotsShown()).toEqual(SLOT_IDS.filter((id) => id !== "slot-vote"));
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();

    const vote = screen.getByRole("link", { name: "Vote now: Guest sd-guest on Show sd-show" });
    expect(vote.getAttribute("href")).toMatch(/^\/nominate\/pledge\?/);
    expect(vote.getAttribute("href")).toContain("guest=sd-guest");
    expect(vote.getAttribute("href")).toContain("podcast=sd-show");

    expect(screen.getByRole("button", { name: "Clear Guest sd-guest" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear Show sd-show" })).toBeInTheDocument();
    // The pick the page opened with is the fan's own: both sides locked.
    expect(screen.getByRole("button", { name: "Unlock Guest sd-guest" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlock Show sd-show" })).toBeInTheDocument();

    expect(published.length).toBeGreaterThan(0);
    expect(published[published.length - 1]).toBe(answer.railFacts);
  });

  it("a URL pair not answered yet: nothing asked, the slots (the hole's Vote now too) stay; once seeded, still nothing asked and the stage's Vote now appears", async () => {
    await openAt("guest=ns-guest&podcast=ns-show");
    await ticks();

    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(slotsShown()).toEqual([...SLOT_IDS]);
    expect(screen.queryByRole("link", { name: /^Vote now/ })).toBeNull();
    // The layout rail waits for the answer.
    expect(published).toEqual([]);

    const answer = pairAnswer("ns-guest", "ns-show");
    await publish({ pairQuery: "podcast=ns-show&guest=ns-guest", guest: "ns-guest", podcast: "ns-show", whole: true, answer });
    await ticks();

    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    const vote = screen.getByRole("link", { name: "Vote now: Guest ns-guest on Show ns-show" });
    expect(vote.getAttribute("href")).toMatch(/^\/nominate\/comment\?.*door=1/);
    expect(screen.queryByTestId("slot-vote")).toBeNull();
    expect(screen.getByTestId("slot-speaker-art")).toBeInTheDocument();
    expect(published[published.length - 1]).toBe(answer.railFacts);
  });

  it("a null answer (the holes failed): the slots go and the stage asks loadPickerPair once", async () => {
    const query = "podcast=nl-show&guest=nl-guest";
    await publish({ pairQuery: query, guest: "nl-guest", podcast: "nl-show", whole: true, answer: null });
    await openAt("guest=nl-guest&podcast=nl-show");

    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));
    expect(actions.loadPickerPair).toHaveBeenCalledWith(query);
    expect(slotsShown()).toEqual([]);
    await ticks();
    expect(actions.loadPickerPair).toHaveBeenCalledTimes(1);
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
  });

  it("one side off the rail with a null mark answered: that side opens empty, loadPickerMarks never asked", async () => {
    const answer: PickerPair = { marks: { speaker: null, show: null }, payoff: null, fans: [], pledgeOffered: false, railFacts: factsFor(null, null) };
    await publish({ pairQuery: "podcast=nm-show", guest: null, podcast: "nm-show", whole: false, answer });
    await openAt("podcast=nm-show");
    await ticks();

    expect(showSocket()).toHaveAccessibleName("Pick a show");
    expect(screen.queryByText("A show's name")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Clear/ })).toBeNull();
    expect(screen.getByText("Pick a speaker, then pick the show.")).toBeInTheDocument();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
  });

  it("a tile pick: the slots go for good, even when the URL comes back to the page's pair", async () => {
    const query = "podcast=lex&guest=tp-guest";
    await publish({ pairQuery: query, guest: "tp-guest", podcast: "lex", whole: true, answer: pairAnswer("tp-guest", "lex") });
    await openAt("guest=tp-guest&podcast=lex");
    expect(screen.getByTestId("slot-speaker-art")).toBeInTheDocument();

    const shows = screen.getByRole("region", { name: "Shows" });
    await act(async () => {
      fireEvent.click(within(shows).getByText("Huberman Lab"));
    });
    expect(slotsShown()).toEqual([]);

    // Back on the page's own pair (the pick adds a favorite to the URL, which the pair's query ignores).
    await act(async () => {
      fireEvent.click(within(shows).getByText("Lex Fridman Podcast"));
    });
    await ticks();
    expect(new URLSearchParams(window.location.search).get("podcast")).toBe("lex");
    expect(slotsShown()).toEqual([]);
    // The stage draws the socket itself now, from the rail's tile.
    expect(showSocket()).toHaveAccessibleName("Pick a show: Lex Fridman Podcast. Choose a different one.");
  });

  it("the landing hero (no slots): none drawn, the URL applied as before, nothing published to a rail", async () => {
    window.history.replaceState(null, "", "/?guest=eric-adams");
    await act(async () => {
      render(<PickerStage speakerRail={SPEAKERS} showRail={SHOWS} teaser={[]} hero />);
    });

    expect(await screen.findByRole("button", { name: "Pick a speaker: Eric Adams. Choose a different one." })).toBeInTheDocument();
    expect(slotsShown()).toEqual([]);
    await ticks();
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(published).toEqual([]);
  });
});
