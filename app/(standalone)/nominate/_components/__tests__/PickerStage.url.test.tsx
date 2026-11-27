/**
 * The picker applies the URL in the browser over the built picker (docs/routes/nominate.md, "The
 * picker applies the URL in the browser"): a slug on a built rail fills its socket with no request;
 * a URL naming both sides asks one action (the pair's, which carries both marks); a URL naming one
 * side asks that side's mark; a pick is a history entry and a tab replaces it, neither through the
 * router; Vote now goes to Pledge only when the pair's answer offers one.
 *
 * The reads cache (`pickerReads`) is module state shared by every test here, so each test names
 * its own slugs (the pair's reads are dropped on unmount, the marks' are not).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { PickerMarks, PickerPair, PickerRail } from "../islands/PickerStage";

const router = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
const actions = { loadPickerMarks: jest.fn(), loadPickerPair: jest.fn(), loadPickerRail: jest.fn() };
jest.mock("../../_lib/pickerActions", () => ({
  loadPickerMarks: (...a: unknown[]) => actions.loadPickerMarks(...a),
  loadPickerPair: (...a: unknown[]) => actions.loadPickerPair(...a),
  loadPickerRail: (...a: unknown[]) => actions.loadPickerRail(...a),
}));
jest.mock("../hooks/webSearch", () => ({
  useWebPeople: () => ({ people: [], searchId: "", loading: false, searched: false, failed: false, limited: false, notice: null }),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
/* Reduced motion by default (a Shuffle lands at once); the shuffle prefetch case turns it off to watch it deal. */
let mockReducedMotion = true;
jest.mock("../hooks/motion", () => {
  const flier = { flier: null, fly: (_a: unknown, _b: unknown, _c: unknown, done: () => void) => done() };
  return { SPARKS: [], useReducedMotion: () => mockReducedMotion, useFlier: () => flier };
});

const { PickerStage } = require("../islands/PickerStage");

const mark = (key: string, name: string) => ({ key, name, src: "", initials: name.slice(0, 2).toUpperCase() });
const ERIC = mark("eric-adams", "Eric Adams");
const LEX = mark("lex", "Lex Fridman Podcast");
const HUBERMAN = mark("huberman", "Huberman Lab");

/** A built rail whose tiles carry the data attributes the stage reads a pick from. */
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
const FACTS = { entry: { kind: "nominate" as const }, guest: null, web: null, podcast: null };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let pushState: jest.SpyInstance;
let replaceState: jest.SpyInstance;

/**
 * Opens the picker on `/nominate?<query>`, watching the history calls it makes from then on. The
 * render is awaited: applying the URL may suspend on a read (React asks for an awaited `act`).
 */
async function openAt(query: string) {
  window.history.replaceState(null, "", query ? `/nominate?${query}` : "/nominate");
  pushState = jest.spyOn(window.history, "pushState");
  replaceState = jest.spyOn(window.history, "replaceState");
  await act(async () => {
    render(<PickerStage speakerRail={SPEAKERS} showRail={SHOWS} teaser={[]} />);
  });
}

const speakerSocket = () => screen.getByRole("button", { name: /^Pick a speaker/ });
const showSocket = () => screen.getByRole("button", { name: /^Pick a show/ });

beforeEach(() => {
  jest.clearAllMocks();
  actions.loadPickerRail.mockResolvedValue(null);
});

afterEach(() => {
  jest.restoreAllMocks();
  mockReducedMotion = true;
  window.history.replaceState(null, "", "/");
});

describe("PickerStage applies the URL", () => {
  it("fills a socket from a built rail's tile with no action call", async () => {
    await openAt("guest=eric-adams");
    expect(await screen.findByRole("button", { name: "Pick a speaker: Eric Adams. Choose a different one." })).toBeInTheDocument();
    expect(showSocket()).toHaveAccessibleName("Pick a show");
    await act(async () => undefined);
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
    expect(actions.loadPickerRail).not.toHaveBeenCalled();
  });

  it("asks loadPickerPair once for a URL naming both sides off the rail, never loadPickerMarks; the sockets pulse, then fill from its marks", async () => {
    const answer = deferred<PickerPair | null>();
    actions.loadPickerPair.mockReturnValue(answer.promise);
    await openAt("guest=both-guest&podcast=both-show");

    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));
    expect(actions.loadPickerPair).toHaveBeenCalledWith("podcast=both-show&guest=both-guest");
    // Both sockets pulse: the mark's own box, a name-shaped bone.
    expect(screen.getByText("A speaker's name")).toBeInTheDocument();
    expect(screen.getByText("A show's name")).toBeInTheDocument();

    await act(async () =>
      answer.resolve({
        marks: { speaker: mark("both-guest", "Both Guest"), show: mark("both-show", "Both Show") },
        payoff: null,
        fans: [],
        pledgeOffered: false,
        railFacts: FACTS,
      }),
    );

    expect(await screen.findByRole("button", { name: "Pick a speaker: Both Guest. Choose a different one." })).toBeInTheDocument();
    expect(showSocket()).toHaveAccessibleName("Pick a show: Both Show. Choose a different one.");
    expect(screen.queryByText("A speaker's name")).toBeNull();
    expect(actions.loadPickerPair).toHaveBeenCalledTimes(1);
    expect(actions.loadPickerMarks).not.toHaveBeenCalled();
  });

  it("asks loadPickerMarks once for a URL naming one side off the rail", async () => {
    const answer = deferred<PickerMarks | null>();
    actions.loadPickerMarks.mockReturnValue(answer.promise);
    await openAt("guest=one-guest");

    await waitFor(() => expect(actions.loadPickerMarks).toHaveBeenCalledTimes(1));
    expect(actions.loadPickerMarks).toHaveBeenCalledWith("one-guest", null);
    expect(screen.getByText("A speaker's name")).toBeInTheDocument();

    await act(async () => answer.resolve({ speaker: mark("one-guest", "One Guest"), show: null }));
    expect(await screen.findByRole("button", { name: "Pick a speaker: One Guest. Choose a different one." })).toBeInTheDocument();
    expect(actions.loadPickerMarks).toHaveBeenCalledTimes(1);
    expect(actions.loadPickerPair).not.toHaveBeenCalled();
  });

  it("empties the side when the marks answer is null (a refused or failed read)", async () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    actions.loadPickerMarks.mockResolvedValue(null);
    await openAt("podcast=gone-show");

    await waitFor(() => expect(actions.loadPickerMarks).toHaveBeenCalledWith(null, "gone-show"));
    await waitFor(() => expect(screen.queryByText("A show's name")).toBeNull());
    expect(showSocket()).toHaveAccessibleName("Pick a show");
    expect(screen.getByText("Pick a speaker, then pick the show.")).toBeInTheDocument();
  });

  it("empties the side when the marks answer names no one for it", async () => {
    actions.loadPickerMarks.mockResolvedValue({ speaker: null, show: null });
    await openAt("guest=nobody-guest");

    await waitFor(() => expect(actions.loadPickerMarks).toHaveBeenCalledWith("nobody-guest", null));
    await waitFor(() => expect(screen.queryByText("A speaker's name")).toBeNull());
    expect(speakerSocket()).toHaveAccessibleName("Pick a speaker");
  });
});

describe("PickerStage writes the URL without the router", () => {
  it("a tile click is a history entry (pushState), never router.push", async () => {
    await openAt("");
    const rail = screen.getByRole("region", { name: "Speakers" });
    fireEvent.click(within(rail).getByText("Eric Adams"));

    expect(pushState).toHaveBeenCalledTimes(1);
    expect(pushState).toHaveBeenCalledWith(null, "", expect.stringMatching(/^\/nominate\?.*guest=eric-adams/));
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(speakerSocket()).toHaveAccessibleName("Pick a speaker: Eric Adams. Choose a different one.");
  });

  it("a tab click replaces the entry (replaceState)", async () => {
    await openAt("");
    const tabs = screen.getByRole("tablist", { name: "Sort speakers" });
    // The new tab's list suspends on its read: an awaited act.
    await act(async () => {
      fireEvent.click(within(tabs).getByRole("tab", { name: "Most Votes" }));
    });

    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, "", expect.stringMatching(/^\/nominate\?.*st=most/));
    expect(pushState).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(actions.loadPickerRail).toHaveBeenCalledWith("speaker", "st=most", false));
  });
});

describe("Vote now", () => {

  const pairAnswer = (pledgeOffered: boolean): PickerPair => ({
    marks: { speaker: ERIC, show: pledgeOffered ? LEX : HUBERMAN },
    payoff: null,
    fans: [],
    pledgeOffered,
    railFacts: FACTS,
  });

  it("goes to Pledge once the pair's answer offers one; pending (no href) while it is on its way", async () => {
    const answer = deferred<PickerPair | null>();
    actions.loadPickerPair.mockReturnValue(answer.promise);
    await openAt("guest=eric-adams");
    // The pick that makes the pair: the stage's own (synchronous) update, so the payoff's
    // boundary shows its pulse while the pair's answer is on its way.
    await act(async () => {
      fireEvent.click(within(screen.getByRole("region", { name: "Shows" })).getByText("Lex Fridman Podcast"));
    });
    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));

    // Pending (disabled, pulsing) while the answer is on its way (PickerStage: `voteReady`); only a
    // pair whose answer failed takes the door.
    const pending = screen.getByRole("link", { name: "Vote now: Eric Adams on Lex Fridman Podcast" });
    expect(pending).toHaveAttribute("aria-busy", "true");
    expect(pending.getAttribute("href")).toBeNull();

    await act(async () => answer.resolve(pairAnswer(true)));
    const vote = await screen.findByRole("link", { name: "Vote now: Eric Adams on Lex Fridman Podcast" });
    await waitFor(() => expect(vote.getAttribute("href")).toMatch(/^\/nominate\/pledge\?/));
    expect(vote.getAttribute("href")).toContain("guest=eric-adams");
    expect(vote.getAttribute("href")).toContain("podcast=lex");
    expect(vote.getAttribute("href")).not.toContain("door=1");
  });

  it("takes the door (/nominate/comment?…&door=1) when the pair offers no pledge", async () => {
    actions.loadPickerPair.mockResolvedValue(pairAnswer(false));
    await openAt("guest=eric-adams&podcast=huberman");

    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));
    const vote = await screen.findByRole("link", { name: "Vote now: Eric Adams on Huberman Lab" });
    await act(async () => undefined);
    expect(vote.getAttribute("href")).toMatch(/^\/nominate\/comment\?.*door=1/);
    expect(vote.getAttribute("href")).toContain("guest=eric-adams");
    expect(vote.getAttribute("href")).toContain("podcast=huberman");
  });
});

/*
 * Vote now's page, prefetched whole once the pair's answer is in (`useNextStepPrefetch`, page.md
 * §11): never while the answer is on its way, on the landing hero, or while a Shuffle deals. The
 * hook prefetches each href once per document (module state), so each case names its own pair on
 * its own rails. jsdom has no requestIdleCallback: the hook runs 200 ms after the href settles.
 */
describe("Vote now's prefetch", () => {
  const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  const prefetched = () => router.prefetch.mock.calls.map(([href, options]) => [href, options?.kind]);

  /** Opens a picker on its own rails at `query`; `hero` is the landing's. */
  async function openOn(query: string, speakers: ReturnType<typeof mark>[], shows: ReturnType<typeof mark>[], hero = false) {
    window.history.replaceState(null, "", hero ? `/${query ? `?${query}` : ""}` : `/nominate${query ? `?${query}` : ""}`);
    await act(async () => {
      render(<PickerStage speakerRail={builtRail(speakers)} showRail={builtRail(shows)} teaser={[]} hero={hero} />);
    });
  }
  const answerFor = (speaker: ReturnType<typeof mark>, show: ReturnType<typeof mark>, pledgeOffered: boolean): PickerPair => ({
    marks: { speaker, show },
    payoff: null,
    fans: [],
    pledgeOffered,
    railFacts: FACTS,
  });

  it("prefetches nothing while the pair's answer is on its way, then Pledge's href once it offers one", async () => {
    const guest = mark("pf-pledge-guest", "Pf Pledge Guest");
    const podcast = mark("pf-pledge-show", "Pf Pledge Show");
    const answer = deferred<PickerPair | null>();
    actions.loadPickerPair.mockReturnValue(answer.promise);
    await openOn(`guest=${guest.key}`, [guest], [podcast]);
    await act(async () => {
      fireEvent.click(within(screen.getByRole("region", { name: "Shows" })).getByText(podcast.name));
    });
    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));
    await wait(300);
    expect(prefetched()).toEqual([]);

    await act(async () => answer.resolve(answerFor(guest, podcast, true)));
    const vote = screen.getByRole("link", { name: `Vote now: ${guest.name} on ${podcast.name}` });
    await waitFor(() => expect(vote.getAttribute("href")).toMatch(/^\/nominate\/pledge\?/));
    await waitFor(() => expect(router.prefetch).toHaveBeenCalledTimes(1));
    expect(prefetched()).toEqual([[vote.getAttribute("href"), "full"]]);
    await wait(300);
    expect(router.prefetch).toHaveBeenCalledTimes(1);
  });

  it("prefetches the door (/nominate/comment?…&door=1) when the pair offers no pledge", async () => {
    const guest = mark("pf-door-guest", "Pf Door Guest");
    const podcast = mark("pf-door-show", "Pf Door Show");
    actions.loadPickerPair.mockResolvedValue(answerFor(guest, podcast, false));
    await openOn(`guest=${guest.key}&podcast=${podcast.key}`, [guest], [podcast]);
    const vote = await screen.findByRole("link", { name: `Vote now: ${guest.name} on ${podcast.name}` });
    await waitFor(() => expect(router.prefetch).toHaveBeenCalledTimes(1));
    expect(vote.getAttribute("href")).toMatch(/^\/nominate\/comment\?.*door=1/);
    expect(prefetched()).toEqual([[vote.getAttribute("href"), "full"]]);
  });

  it("prefetches nothing on the landing hero", async () => {
    const guest = mark("pf-hero-guest", "Pf Hero Guest");
    const podcast = mark("pf-hero-show", "Pf Hero Show");
    actions.loadPickerPair.mockResolvedValue(answerFor(guest, podcast, false));
    await openOn(`guest=${guest.key}&podcast=${podcast.key}`, [guest], [podcast], true);
    const vote = await screen.findByRole("link", { name: `Vote now: ${guest.name} on ${podcast.name}` });
    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(vote.getAttribute("href")).toMatch(/^\/nominate\/comment\?/));
    await wait(400);
    expect(prefetched()).toEqual([]);
  });

  it("prefetches nothing while a Shuffle deals, then the pair it lands on", async () => {
    mockReducedMotion = false;
    const guest = mark("pf-shuffle-guest", "Pf Shuffle Guest");
    const shows = [mark("pf-shuffle-a", "Pf Shuffle A"), mark("pf-shuffle-b", "Pf Shuffle B"), mark("pf-shuffle-c", "Pf Shuffle C")];
    const first = deferred<PickerPair | null>();
    actions.loadPickerPair.mockImplementation((query: string) =>
      query.includes("podcast=pf-shuffle-a&") || query.endsWith("podcast=pf-shuffle-a")
        ? first.promise
        : Promise.resolve(answerFor(guest, shows.find((m) => query.includes(`podcast=${m.key}`)) ?? shows[1], false)),
    );
    await openOn(`guest=${guest.key}&podcast=${shows[0].key}`, [guest], shows);
    await waitFor(() => expect(actions.loadPickerPair).toHaveBeenCalledTimes(1));

    // The URL's show is held; free it, then deal it while the pair's answer is still on its way.
    const unlock = await screen.findByRole("button", { name: `Unlock ${shows[0].name}` });
    // The stage suspends on the pair's read: awaited acts.
    await act(async () => {
      fireEvent.click(unlock);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Shuffle" }));
    });
    expect(screen.getByRole("button", { name: "Shuffle" })).toHaveAttribute("aria-busy", "true");
    await act(async () => first.resolve(answerFor(guest, shows[0], false)));
    await wait(600);
    expect(screen.getByRole("button", { name: "Shuffle" })).toHaveAttribute("aria-busy", "true");
    expect(prefetched()).toEqual([]);

    // It lands (1.6 s for one side) on a new show; that pair's Vote now is prefetched, once.
    await waitFor(() => expect(screen.getByRole("button", { name: "Shuffle" })).not.toHaveAttribute("aria-busy"), { timeout: 3000 });
    await waitFor(() => expect(router.prefetch).toHaveBeenCalledTimes(1), { timeout: 2000 });
    const [href] = router.prefetch.mock.calls[0];
    expect(href).toMatch(/^\/nominate\/comment\?.*door=1/);
    expect(href).toContain(`guest=${guest.key}`);
    expect(href).not.toContain(`podcast=${shows[0].key}`);
  }, 15000);
});
