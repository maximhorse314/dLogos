/**
 * What the pledge step's facts hole publishes (`pledgeData`, `frames/PledgeFrame.tsx`): the show's
 * ladder (the switch read's, else the show's own), the entry kind, where a confirmed pledge hands
 * over, where the journey's skip goes, and the URL state with `door` cleared. The reads are
 * stubbed at their module; the frame's server and client pieces are stubbed so the module loads.
 */
import type { FlowEntry } from "@/lib/nominate/logic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../../_lib/state";
import type { PairModel } from "../Steps";
import { pledgeData } from "../frames/PledgeFrame";

const mockLoadPledgeStats = jest.fn();
const mockLoadPledgeAmounts = jest.fn();
const mockLoadPledgeBeneficiary = jest.fn();

jest.mock("../../_lib/pledgeReads", () => ({
  loadPledgeStats: (...args: unknown[]) => mockLoadPledgeStats(...args),
  loadPledgeAmounts: (...args: unknown[]) => mockLoadPledgeAmounts(...args),
  loadPledgeBeneficiary: (...args: unknown[]) => mockLoadPledgeBeneficiary(...args),
  loadRecentPledges: jest.fn(),
}));
jest.mock("../../_lib/viewerActions", () => ({ loadNominateViewerPart: jest.fn() }));
jest.mock("@/app/_shared/islands/viewer/ViewerSwap", () => ({ ViewerSwap: () => null }));
jest.mock("../StepPage", () => ({ Hole: () => null, StepPairChip: () => null, pairModelOf: jest.fn() }));
jest.mock("../islands/PledgeForm", () => ({ PledgeForm: () => null, PublishPledgeViewer: () => null }));
jest.mock("../islands/PledgePending", () => ({ RecentPledgePulse: () => null }));
jest.mock("../islands/pledgeLazy", () => ({ RecentPledgeLine: () => null }));

const speaker = { key: "demis", slug: "demis-hassabis", profileId: "p-1", name: "Demis Hassabis" } as unknown as LiveSpeaker;
const STATS = { totalAmountCents: 142_500, uniqueBackers: 7 };
const BENEFICIARY = { status: "unconfigured", message: "none" };

function modelFor(entry: FlowEntry, show: Partial<LiveShow> = {}): PairModel {
  const state = { ...parseFlowUrl(new URLSearchParams("podcast=dwarkesh&guest=demis-hassabis&door=1"), "pledge"), door: true };
  return {
    state,
    entry,
    step: "pledge",
    speaker,
    show: { key: "dwarkesh", slug: "dwarkesh", id: "pod-1", name: "Dwarkesh", ...show } as LiveShow,
    rail: [],
    locked: false,
    reachedIndex: 0,
    entryRailIndex: 0,
    hostname: "localhost",
  } as unknown as PairModel;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLoadPledgeStats.mockResolvedValue(STATS);
  mockLoadPledgeAmounts.mockResolvedValue(null);
  mockLoadPledgeBeneficiary.mockResolvedValue(BENEFICIARY);
});

describe("pledgeData", () => {
  it("passes the reads through with the pair, and the host", async () => {
    const model = modelFor({ kind: "pledge" });
    const data = await pledgeData(model);
    expect(mockLoadPledgeStats).toHaveBeenCalledWith(speaker, model.show);
    expect(mockLoadPledgeAmounts).toHaveBeenCalledWith(model.show);
    expect(mockLoadPledgeBeneficiary).toHaveBeenCalledWith(speaker, model.show);
    expect(data.stats).toBe(STATS);
    expect(data.beneficiary).toBe(BENEFICIARY);
    expect(data.speaker).toBe(speaker);
    expect(data.hostname).toBe("localhost");
  });

  describe("show.pledgeAmounts", () => {
    it("is the switch read's ladder when it answers", async () => {
      mockLoadPledgeAmounts.mockResolvedValue([1_000, 5_000]);
      const data = await pledgeData(modelFor({ kind: "pledge" }, { pledgeAmounts: [2_500] }));
      expect(data.show.pledgeAmounts).toEqual([1_000, 5_000]);
      expect(data.show.slug).toBe("dwarkesh");
    });

    it("falls back to the show's own when the read answers null", async () => {
      const data = await pledgeData(modelFor({ kind: "pledge" }, { pledgeAmounts: [2_500] }));
      expect(data.show.pledgeAmounts).toEqual([2_500]);
    });

    it("is null when neither has one", async () => {
      const data = await pledgeData(modelFor({ kind: "pledge" }));
      expect(data.show.pledgeAmounts).toBeNull();
    });
  });

  it("says entryKind voted only for a voted entry, pledge otherwise", async () => {
    expect((await pledgeData(modelFor({ kind: "voted", pledge: true }))).entryKind).toBe("voted");
    for (const entry of [{ kind: "pledge" }, { kind: "nominate", pledge: true }, { kind: "quick", pledge: true }] as FlowEntry[]) {
      expect((await pledgeData(modelFor(entry))).entryKind).toBe("pledge");
    }
  });

  describe("afterStep and skipStep", () => {
    it.each<[string, FlowEntry]>([
      ["nominate", { kind: "nominate", pledge: true }],
      ["quick", { kind: "quick", pledge: true }],
      ["voted", { kind: "voted", pledge: true }],
    ])("a journey (%s) hands over to backingComment and skips to comment", async (_name, entry) => {
      const data = await pledgeData(modelFor(entry));
      expect(data.afterStep).toBe("backingComment");
      expect(data.skipStep).toBe("comment");
    });

    it("a rail with backingComment (the pledge takeover) hands over to it, with no skip", async () => {
      const data = await pledgeData(modelFor({ kind: "pledge" }));
      expect(data.afterStep).toBe("backingComment");
      expect(data.skipStep).toBeUndefined();
    });

    it.each<[string, FlowEntry]>([
      ["rally", { kind: "rally" }],
      ["voice", { kind: "voice" }],
    ])("anything else (%s) hands over to rally, with no skip", async (_name, entry) => {
      const data = await pledgeData(modelFor(entry));
      expect(data.afterStep).toBe("rally");
      expect(data.skipStep).toBeUndefined();
    });
  });

  it("clears door on the state and keeps the rest", async () => {
    const model = modelFor({ kind: "pledge" });
    expect(model.state.door).toBe(true);
    const data = await pledgeData(model);
    expect(data.state).toEqual({ ...model.state, door: false });
    expect(model.state.door).toBe(true);
  });
});
