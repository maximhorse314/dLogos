/** @jest-environment node */
/**
 * The picker's answer for a URL (`VoteStep.pickerPairOf`), shared by `loadPickerPair` and the
 * page's holes (`PickerHoles.tsx`): what it reads for the model `resolveFlow` gives, and what it
 * answers. `resolveFlow` and the data loaders are fakes; the marks and the payoff are the real code.
 */
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";

const resolveFlow = jest.fn();
jest.mock("../../_lib/flow", () => ({ resolveFlow: (...a: unknown[]) => resolveFlow(...a) }));

const loadPairStatus = jest.fn();
const loadFans = jest.fn();
jest.mock("../../_lib/data", () => ({
  loadPairStatus: (...a: unknown[]) => loadPairStatus(...a),
  loadFans: (...a: unknown[]) => loadFans(...a),
  loadShowRail: jest.fn(),
  loadSpeakerRail: jest.fn(),
  loadTeaser: jest.fn(),
}));
// Not under test: the built picker's cache, its client stage and the viewer swap.
jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("../../_lib/viewerActions", () => ({ loadNominateViewerPart: jest.fn() }));
jest.mock("@/app/_shared/islands/viewer/ViewerSwap", () => ({ ViewerSwap: () => null }));
jest.mock("../islands/lazy", () => ({ PickerStage: () => null }));

import { pickerPairOf } from "../VoteStep";

const SPEAKER = { slug: "demis-hassabis", key: "demis-hassabis", name: "Demis Hassabis", imageUrl: null } as unknown as LiveSpeaker;
const SHOW = { slug: "dwarkesh", name: "Dwarkesh Podcast", imageUrl: null } as unknown as LiveShow;
const SPEAKER_MARK = { key: "demis-hassabis", name: "Demis Hassabis", src: "", initials: "DH" };
const SHOW_MARK = { key: "dwarkesh", name: "Dwarkesh Podcast", src: "", initials: "DP" };
const FACTS = { entry: { kind: "nominate" }, guest: "demis-hassabis", web: null, podcast: "dwarkesh" };
const QUERY = "guest=demis-hassabis&podcast=dwarkesh";

function resolved(model: { speaker: LiveSpeaker | null; show: LiveShow | null; rail: string[] }) {
  resolveFlow.mockResolvedValue({ kind: "ok", model: { ...model, railFacts: FACTS } });
}

beforeEach(() => {
  jest.clearAllMocks();
  loadPairStatus.mockResolvedValue({ exists: true, votes: 12, href: "/podcasts/dwarkesh/guests/demis-hassabis" });
  loadFans.mockResolvedValue({ fans: [{ id: "fan-1" }], total: 12 });
});

it("resolves the query as the vote step's page does", async () => {
  resolved({ speaker: SPEAKER, show: SHOW, rail: ["vote", "comment"] });
  await pickerPairOf(QUERY);
  expect(resolveFlow).toHaveBeenCalledWith("vote", QUERY);
});

it("a whole pair: both marks, the live payoff and fans, the pledge offer from the model's step list", async () => {
  resolved({ speaker: SPEAKER, show: SHOW, rail: ["vote", "pledge", "comment"] });
  const answer = await pickerPairOf(QUERY);

  expect(answer).toMatchObject({
    marks: { speaker: SPEAKER_MARK, show: SHOW_MARK },
    payoff: { kind: "join", votes: 12, pill: "You'd be voter #13" },
    fans: [{ id: "fan-1" }],
    pledgeOffered: true,
    railFacts: FACTS,
  });
  expect(loadPairStatus).toHaveBeenCalledWith(SPEAKER, SHOW);
  expect(loadFans).toHaveBeenCalledWith(SHOW, SPEAKER);
});

it("offers no pledge when the model's step list has no pledge step; a first pair reads no fans", async () => {
  resolved({ speaker: SPEAKER, show: SHOW, rail: ["vote", "comment"] });
  loadPairStatus.mockResolvedValue({ exists: false, votes: 0, href: null });
  await expect(pickerPairOf(QUERY)).resolves.toMatchObject({ pledgeOffered: false, payoff: { kind: "first" }, fans: [] });
  expect(loadFans).not.toHaveBeenCalled();
});

it("answers null on a redirect, reading nothing", async () => {
  resolveFlow.mockResolvedValue({ kind: "redirect", href: "/nominate/pledge?x=1", railFacts: FACTS });
  await expect(pickerPairOf(QUERY)).resolves.toBeNull();
  expect(loadPairStatus).not.toHaveBeenCalled();
  expect(loadFans).not.toHaveBeenCalled();
});

it("without a whole pair: no payoff read, payoff null, a null mark for the side that resolved nothing", async () => {
  resolved({ speaker: null, show: SHOW, rail: ["vote", "comment"] });
  await expect(pickerPairOf("guest=nobody&podcast=dwarkesh")).resolves.toEqual({
    payoff: null,
    fans: [],
    pledgeOffered: false,
    railFacts: FACTS,
    marks: { speaker: null, show: SHOW_MARK },
  });

  resolved({ speaker: SPEAKER, show: null, rail: ["vote"] });
  await expect(pickerPairOf("guest=demis-hassabis&podcast=no-show")).resolves.toMatchObject({
    payoff: null,
    marks: { speaker: SPEAKER_MARK, show: null },
  });
  expect(loadPairStatus).not.toHaveBeenCalled();
  expect(loadFans).not.toHaveBeenCalled();
});
