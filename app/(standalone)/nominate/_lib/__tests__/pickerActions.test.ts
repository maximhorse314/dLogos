/** @jest-environment node */
/**
 * The picker's Server Actions (`_lib/pickerActions.ts`): what each asks the loaders for the state
 * the browser names, and what it answers. `guard` is a stub (its schema and rate limit are pinned
 * in `lib/guard`'s own tests): a refusal throws, which each action answers as null. The URL's
 * parsing is the real `parseFlowUrl`; the loaders and VoteStep's helpers are fakes. The pair's
 * answer is VoteStep's `pickerPairOf` (shared with the page's holes): here, that it is asked with
 * the query as the page keys it and answered as is.
 */
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../state";

const guard = jest.fn(async (raw: unknown, _config: unknown) => ({ input: raw }));
jest.mock("@/lib/guard", () => ({ guard: (raw: unknown, config: unknown) => guard(raw, config) }));

const data = {
  loadSpeakerRail: jest.fn(),
  loadShowRail: jest.fn(),
  loadSpeaker: jest.fn(),
  loadShow: jest.fn(),
};
jest.mock("../data", () => ({
  loadSpeakerRail: (...a: unknown[]) => data.loadSpeakerRail(...a),
  loadShowRail: (...a: unknown[]) => data.loadShowRail(...a),
  loadSpeaker: (...a: unknown[]) => data.loadSpeaker(...a),
  loadShow: (...a: unknown[]) => data.loadShow(...a),
}));

const queryOf = jest.fn(async (params: Record<string, string>) => `sorted:${new URLSearchParams(params).toString()}`);
jest.mock("../flow", () => ({
  queryOf: (params: Record<string, string>) => queryOf(params),
}));

const voteStep = {
  pickerRail: jest.fn((side: string, _state: unknown, _read: unknown, hero: boolean) => ({ built: `${side}:${hero}` })),
  pickerPairOf: jest.fn(),
};
jest.mock("../../_components/VoteStep", () => ({
  pickerRail: (...a: [string, unknown, unknown, boolean]) => voteStep.pickerRail(...a),
  pickerPairOf: (...a: unknown[]) => voteStep.pickerPairOf(...a),
  speakerMark: (s: { slug: string; name: string }) => ({ key: s.slug, name: s.name, src: "", initials: "S" }),
  showMark: (s: { slug: string; name: string }) => ({ key: s.slug, name: s.name, src: "", initials: "P" }),
}));

import { loadPickerMarks, loadPickerPair, loadPickerRail } from "../pickerActions";

const SPEAKER = { slug: "demis-hassabis", name: "Demis Hassabis" } as LiveSpeaker;
const SHOW = { slug: "dwarkesh", name: "Dwarkesh Podcast" } as LiveShow;
const SPEAKER_MARK = { key: "demis-hassabis", name: "Demis Hassabis", src: "", initials: "S" };
const SHOW_MARK = { key: "dwarkesh", name: "Dwarkesh Podcast", src: "", initials: "P" };
const RAIL_READ = { items: [], hasMore: false, failed: false };
const FACTS = { entry: { kind: "nominate" }, guest: "demis-hassabis", web: null, podcast: "dwarkesh" };

beforeEach(() => {
  jest.clearAllMocks();
  guard.mockImplementation(async (raw: unknown) => ({ input: raw }));
  data.loadSpeakerRail.mockResolvedValue(RAIL_READ);
  data.loadShowRail.mockResolvedValue(RAIL_READ);
  data.loadSpeaker.mockImplementation(async (slug: string) => (slug === SPEAKER.slug ? SPEAKER : null));
  data.loadShow.mockImplementation(async (slug: string) => (slug === SHOW.slug ? SHOW : null));
});

describe("a refused guard", () => {
  beforeEach(() => guard.mockRejectedValue(new Error("rate_limited")));

  it("answers null for the rail, asking no loader", async () => {
    await expect(loadPickerRail("speaker", "sq=x", false)).resolves.toBeNull();
    expect(data.loadSpeakerRail).not.toHaveBeenCalled();
    expect(voteStep.pickerRail).not.toHaveBeenCalled();
  });

  it("answers null for the marks, asking no loader", async () => {
    await expect(loadPickerMarks("demis-hassabis", "dwarkesh")).resolves.toBeNull();
    expect(data.loadSpeaker).not.toHaveBeenCalled();
    expect(data.loadShow).not.toHaveBeenCalled();
  });

  it("answers null for the pair, resolving nothing", async () => {
    await expect(loadPickerPair("guest=demis-hassabis&podcast=dwarkesh")).resolves.toBeNull();
    expect(queryOf).not.toHaveBeenCalled();
    expect(voteStep.pickerPairOf).not.toHaveBeenCalled();
  });
});

describe("loadPickerRail", () => {
  it("reads the speakers' rail for the query as parseFlowUrl clamps it, passing hero", async () => {
    const query = "sq=chris&sp=999&st=bogus&pq=ignored";
    const answer = await loadPickerRail("speaker", query, true);

    const clamped = parseFlowUrl(new URLSearchParams(query), "vote");
    expect(clamped.speakerRail).toEqual({ tab: "trending", query: "chris", category: null, pages: 8, favorites: [] });
    expect(data.loadSpeakerRail).toHaveBeenCalledWith(clamped.speakerRail);
    expect(data.loadShowRail).not.toHaveBeenCalled();
    expect(voteStep.pickerRail).toHaveBeenCalledWith("speaker", clamped, RAIL_READ, true);
    expect(answer).toEqual({ built: "speaker:true" });
  });

  it("reads the shows' rail for the show side, hero off", async () => {
    const query = "pt=most&pc=science&pp=2";
    const answer = await loadPickerRail("show", query, false);

    const state = parseFlowUrl(new URLSearchParams(query), "vote");
    expect(state.showRail).toEqual({ tab: "most", query: "", category: "science", pages: 2, favorites: [] });
    expect(data.loadShowRail).toHaveBeenCalledWith(state.showRail);
    expect(data.loadSpeakerRail).not.toHaveBeenCalled();
    expect(voteStep.pickerRail).toHaveBeenCalledWith("show", state, RAIL_READ, false);
    expect(answer).toEqual({ built: "show:false" });
  });

  it("passes the browser's arguments to guard with the rail's rate-limit key", async () => {
    await loadPickerRail("speaker", "sq=a", false);
    expect(guard).toHaveBeenCalledWith(
      { side: "speaker", query: "sq=a", hero: false },
      expect.objectContaining({ limit: expect.objectContaining({ key: "nominate-picker-rail" }) }),
    );
  });
});

describe("loadPickerMarks", () => {
  it("maps found slugs to marks", async () => {
    await expect(loadPickerMarks("demis-hassabis", "dwarkesh")).resolves.toEqual({ speaker: SPEAKER_MARK, show: SHOW_MARK });
  });

  it("maps a slug that names no one to null", async () => {
    await expect(loadPickerMarks("nobody", "dwarkesh")).resolves.toEqual({ speaker: null, show: SHOW_MARK });
    await expect(loadPickerMarks("demis-hassabis", "no-show")).resolves.toEqual({ speaker: SPEAKER_MARK, show: null });
  });

  it("asks nothing for a side it was not given", async () => {
    await expect(loadPickerMarks(null, "dwarkesh")).resolves.toEqual({ speaker: null, show: SHOW_MARK });
    expect(data.loadSpeaker).not.toHaveBeenCalled();
    await expect(loadPickerMarks("demis-hassabis", null)).resolves.toEqual({ speaker: SPEAKER_MARK, show: null });
    expect(data.loadShow).toHaveBeenCalledTimes(1);
  });
});

describe("loadPickerPair", () => {
  const QUERY = "podcast=dwarkesh&guest=demis-hassabis";
  const ANSWER = {
    payoff: { kind: "join", count: 12 },
    fans: [{ id: "fan-1" }],
    pledgeOffered: true,
    railFacts: FACTS,
    marks: { speaker: SPEAKER_MARK, show: SHOW_MARK },
  };

  it("asks pickerPairOf with the query as the page keys it (queryOf)", async () => {
    voteStep.pickerPairOf.mockResolvedValue(ANSWER);
    await loadPickerPair(QUERY);
    expect(queryOf).toHaveBeenCalledWith({ podcast: "dwarkesh", guest: "demis-hassabis" });
    expect(voteStep.pickerPairOf).toHaveBeenCalledTimes(1);
    expect(voteStep.pickerPairOf).toHaveBeenCalledWith("sorted:podcast=dwarkesh&guest=demis-hassabis");
  });

  it("answers pickerPairOf's answer as is", async () => {
    voteStep.pickerPairOf.mockResolvedValue(ANSWER);
    await expect(loadPickerPair(QUERY)).resolves.toBe(ANSWER);
  });

  it("answers null when pickerPairOf does (a URL that belongs on another step)", async () => {
    voteStep.pickerPairOf.mockResolvedValue(null);
    await expect(loadPickerPair(QUERY)).resolves.toBeNull();
  });

  it("passes the browser's query to guard with the pair's rate-limit key", async () => {
    voteStep.pickerPairOf.mockResolvedValue(null);
    await loadPickerPair(QUERY);
    expect(guard).toHaveBeenCalledWith(
      { query: QUERY },
      expect.objectContaining({ limit: expect.objectContaining({ key: "nominate-picker-pair" }) }),
    );
  });
});
