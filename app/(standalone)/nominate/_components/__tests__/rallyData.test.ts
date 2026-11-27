/**
 * Rally's data decisions (`frames/rallyData.tsx`): the variant, who answers the step's data
 * (`rallyViewerMode`), whether the copy can differ for a signed-in fan, and the exit / Back / done
 * links `rallyData` builds per entry. The loaders are stubbed; the URL helpers and the copy are real.
 */
import { rallyCopyFor } from "@/lib/nominate/pledgeLogic";
import { railFor, type FlowEntry } from "@/lib/nominate/logic";
import type { OwnSignature } from "@/services/votes";
import { parseFlowUrl } from "../../_lib/state";
import type { PairModel } from "../Steps";
import { rallyAmountHeld, rallyCopyFollowsViewer, rallyData, rallySignedOutCopy, rallyVariant, rallyViewerMode } from "../frames/rallyData";

const mockConfirmedPledge = jest.fn();
const mockPaidBoost = jest.fn();
const mockViewerPledge = jest.fn();

jest.mock("../../_lib/data", () => ({
  loadPairStatus: () => Promise.resolve(null),
  loadCatalysts: () => Promise.resolve([]),
  loadCustomCards: () => Promise.resolve([]),
}));
jest.mock("../../_lib/pledgeReads", () => ({
  loadConfirmedPledge: (...args: unknown[]) => mockConfirmedPledge(...args),
  loadPaidBoost: (...args: unknown[]) => mockPaidBoost(...args),
  loadViewerPledge: (...args: unknown[]) => mockViewerPledge(...args),
}));
// A server component reading roles: not under test (the data only carries it as a slot).
jest.mock("@/app/_shared/share/AddCatalystGate", () => ({ AddCatalystGate: () => null }));

type Kind = FlowEntry["kind"];
const KINDS: Kind[] = ["rally", "pledge", "boost", "voted", "nominate", "quick", "voice"];
const PLEDGE = { amountCents: 2500 };
const BOOST = { amountCents: 1000 };

const speaker = { key: "demis-hassabis", slug: "demis-hassabis", name: "Demis Hassabis", handle: "demishassabis", imageUrl: "" };
const show = { key: "dwarkesh", slug: "dwarkesh", id: "00000000-0000-4000-8000-000000000001", name: "Dwarkesh Podcast", imageUrl: "" };

/** A pair model for `kind`, its URL carrying `params` (pl, bo, back, card...). */
function modelOf(kind: Kind, params: Record<string, string> = {}): PairModel {
  const state = parseFlowUrl({ entry: kind, podcast: show.slug, guest: speaker.slug, ...params }, "rally");
  const entry = { kind } as FlowEntry;
  return { state, entry, step: "rally", speaker, show, rail: railFor(entry) } as unknown as PairModel;
}

const own = { signatureNumber: 21, inviteCode: "abc123", comment: "Because." } as unknown as OwnSignature;

describe("rallyVariant", () => {
  const table: [Kind, unknown, unknown, string][] = [
    ["rally", null, null, "share"],
    ["rally", PLEDGE, BOOST, "share"],
    ["pledge", null, null, "share"],
    ["pledge", PLEDGE, null, "after-pledge"],
    ["pledge", null, BOOST, "share"],
    ["boost", null, null, "share"],
    ["boost", null, BOOST, "after-boost"],
    ["boost", PLEDGE, null, "share"],
    ["voted", null, null, "after-vote"],
    ["voted", PLEDGE, null, "after-pledge"],
    ["voted", null, BOOST, "after-vote"],
    ["nominate", null, null, "after-vote"],
    ["nominate", PLEDGE, null, "after-pledge"],
    ["quick", null, null, "after-vote"],
    ["quick", PLEDGE, null, "after-pledge"],
    ["voice", null, null, "after-vote"],
    ["voice", PLEDGE, null, "after-vote"],
    ["voice", null, BOOST, "after-vote"],
  ];
  it.each(table)("%s with pledge %p and boost %p is %s", (kind, pledge, boost, variant) => {
    expect(rallyVariant(kind, pledge, boost)).toBe(variant);
  });

  it("states no money signed out: no entry reaches a money variant without a row", () => {
    for (const kind of KINDS) expect(rallyVariant(kind, null, null)).not.toMatch(/^after-(pledge|boost)$/);
  });
});

describe("rallyViewerMode", () => {
  it("is none for an own signature with no money in the URL", () => {
    for (const kind of KINDS) expect(rallyViewerMode(modelOf(kind), own)).toBe("none");
  });

  it("is swap for an own signature with money in the URL", () => {
    expect(rallyViewerMode(modelOf("pledge", { pl: "p1" }), own)).toBe("swap");
    expect(rallyViewerMode(modelOf("boost", { bo: "b1" }), own)).toBe("swap");
    expect(rallyViewerMode(modelOf("voted", { pl: "p1" }), own)).toBe("swap");
  });

  it.each(["nominate", "quick", "voice", "voted"] as Kind[])("is goto for %s with no own signature (the entry claims a vote)", (kind) => {
    expect(rallyViewerMode(modelOf(kind), null)).toBe("goto");
    expect(rallyViewerMode(modelOf(kind, { pl: "p1" }), null)).toBe("goto");
  });

  it.each(["rally", "pledge", "boost"] as Kind[])("is swap for %s with no own signature (no vote claimed)", (kind) => {
    expect(rallyViewerMode(modelOf(kind), null)).toBe("swap");
  });
});

describe("rallyAmountHeld", () => {
  it("holds the amount line only for the fan's own money in the URL", () => {
    expect(rallyAmountHeld(modelOf("pledge", { pl: "p1" }))).toBe(true);
    expect(rallyAmountHeld(modelOf("boost", { bo: "b1" }))).toBe(true);
    for (const kind of KINDS) expect(rallyAmountHeld(modelOf(kind))).toBe(false);
  });
});

describe("rallyCopyFollowsViewer", () => {
  it("follows the viewer for goto", () => {
    expect(rallyCopyFollowsViewer(modelOf("nominate"), null)).toBe(true);
    expect(rallyCopyFollowsViewer(modelOf("voice"), null)).toBe(true);
  });

  it("follows the viewer for a swap with pl or bo in the URL", () => {
    expect(rallyCopyFollowsViewer(modelOf("pledge", { pl: "p1" }), null)).toBe(true);
    expect(rallyCopyFollowsViewer(modelOf("boost", { bo: "b1" }), null)).toBe(true);
    expect(rallyCopyFollowsViewer(modelOf("voted", { pl: "p1" }), own)).toBe(true);
  });

  it("does not follow the viewer for a swap with no money in the URL", () => {
    expect(rallyCopyFollowsViewer(modelOf("rally"), null)).toBe(false);
    expect(rallyCopyFollowsViewer(modelOf("pledge"), null)).toBe(false);
    expect(rallyCopyFollowsViewer(modelOf("boost"), null)).toBe(false);
  });

  it("does not follow the viewer for none", () => {
    for (const kind of KINDS) expect(rallyCopyFollowsViewer(modelOf(kind), own)).toBe(false);
  });
});

describe("rallySignedOutCopy", () => {
  it.each(KINDS)("%s states the no-money copy of its variant", (kind) => {
    expect(rallySignedOutCopy(modelOf(kind))).toEqual(rallyCopyFor(rallyVariant(kind, null, null), null, null));
    expect(rallySignedOutCopy(modelOf(kind, { pl: "p1", bo: "b1" })).claimsPledge).toBe(false);
  });
});

describe("rallyData: the exit label, Back and done", () => {
  const pledgeRow = { amountCents: 2500, organizationName: "GiveDirectly", organizationLogoUrl: null, backerName: "Jane D.", backerImageUrl: null };
  const boostRow = { amountCents: 1000, backerName: "Jane D." };

  beforeEach(() => {
    mockConfirmedPledge.mockReset().mockResolvedValue(null);
    mockPaidBoost.mockReset().mockResolvedValue(null);
    mockViewerPledge.mockReset().mockResolvedValue(null);
  });

  const dataFor = (kind: Kind, params: Record<string, string> = {}, sig: OwnSignature | null = own) => rallyData(modelOf(kind, params), sig, null);

  describe("deferLabel", () => {
    const noMoney: [Kind, string][] = [
      ["rally", "Done"],
      ["pledge", "Done"],
      ["boost", "Done"],
      ["voted", "Done"],
      ["nominate", "Share later"],
      ["quick", "Share later"],
      ["voice", "Share later"],
    ];
    it.each(noMoney)("%s with no money reads %s", async (kind, label) => {
      expect((await dataFor(kind)).deferLabel).toBe(label);
    });

    it.each(["pledge", "voted", "nominate", "quick"] as Kind[])("%s after a pledge reads View nomination", async (kind) => {
      mockConfirmedPledge.mockResolvedValue(pledgeRow);
      expect((await dataFor(kind, { pl: "p1" })).deferLabel).toBe("View nomination");
    });

    it("a boost entry after a boost reads View nomination", async () => {
      mockPaidBoost.mockResolvedValue(boostRow);
      expect((await dataFor("boost", { bo: "b1" })).deferLabel).toBe("View nomination");
    });

    it("money that is not this entry's own does not change the label", async () => {
      mockConfirmedPledge.mockResolvedValue(pledgeRow);
      expect((await dataFor("rally", { pl: "p1" })).deferLabel).toBe("Done");
      expect((await dataFor("voice", { pl: "p1" })).deferLabel).toBe("Share later");
      mockPaidBoost.mockResolvedValue(boostRow);
      expect((await dataFor("nominate", { bo: "b1" })).deferLabel).toBe("Share later");
    });

    it("a URL pledge id whose row is not confirmed reads as no money", async () => {
      expect((await dataFor("pledge", { pl: "p1" })).deferLabel).toBe("Done");
    });
  });

  describe("backHref", () => {
    it("is null for a rally entry (nothing behind it)", async () => {
      expect((await dataFor("rally")).backHref).toBeNull();
    });

    it.each(["pledge", "boost"] as Kind[])("%s goes back to the backing comment", async (kind) => {
      expect((await dataFor(kind)).backHref).toMatch(/^\/nominate\/backing-comment\?/);
    });

    it.each(["voted", "nominate", "quick", "voice"] as Kind[])("%s with no money goes back to comment", async (kind) => {
      const href = (await dataFor(kind)).backHref;
      expect(href).toMatch(/^\/nominate\/comment(\?|$)/);
      expect(href).not.toContain("door=1");
    });

    it("a journey that moved money goes back to the post-pledge comment", async () => {
      mockConfirmedPledge.mockResolvedValue(pledgeRow);
      const href = (await dataFor("voted", { pl: "p1" })).backHref;
      expect(href).toMatch(/^\/nominate\/backing-comment\?/);
      expect(href).toContain("pl=p1");
    });

    it("keeps the pair in the link", async () => {
      const href = (await dataFor("voice")).backHref!;
      const q = new URLSearchParams(href.split("?")[1]);
      expect(q.get("entry")).toBe("voice");
      expect(q.get("podcast")).toBe(show.slug);
      expect(q.get("guest")).toBe(speaker.slug);
    });
  });

  describe("doneHref", () => {
    it.each(["rally", "pledge", "boost", "voted"] as Kind[])("%s with a caller hands back to it", async (kind) => {
      expect((await dataFor(kind, { back: "/podcasts/dwarkesh" })).doneHref).toBe("/podcasts/dwarkesh");
    });

    it("keeps the sign-up on the hand-back", async () => {
      expect((await dataFor("rally", { back: "/podcasts/dwarkesh", auth: "x" })).doneHref).toBe("/podcasts/dwarkesh?auth=x");
    });

    it.each(["nominate", "quick", "voice"] as Kind[])("%s ends on the done step even with a caller", async (kind) => {
      expect((await dataFor(kind, { back: "/podcasts/dwarkesh" })).doneHref).toMatch(/^\/nominate\/done\?/);
    });

    it.each(KINDS)("%s with no caller ends on the done step", async (kind) => {
      expect((await dataFor(kind)).doneHref).toMatch(/^\/nominate\/done\?/);
    });
  });

  it("states the money only when its row is confirmed", async () => {
    mockConfirmedPledge.mockResolvedValue(pledgeRow);
    const d = await dataFor("pledge", { pl: "p1" });
    expect(d.variant).toBe("after-pledge");
    expect(d.copy.claimsPledge).toBe(true);
    expect(d.pledge).toEqual({ amountCents: 2500, organizationName: "GiveDirectly", organizationLogoUrl: null });
    expect(mockViewerPledge).not.toHaveBeenCalled();
  });
});
