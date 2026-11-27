import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import {
  deriveTriad,
  fanStatuses,
  fundingForCause,
  lastHour,
  liveLines,
  raisedUsd,
  rankClips,
  rankFans,
  rankShows,
  rankTopics,
  sourceCount,
  sparklinePoints,
  topMoments,
  totalVotes,
} from "../derive";
import { mockIntegrityIssues } from "../integrity";
import { makeMock, makeResearch } from "./fixtures";

const research = () => ResearchDossierSchema.parse(makeResearch());
const mock = () => MockLayerSchema.parse(makeMock());

describe("derive", () => {
  it("totals votes and money", () => {
    expect(totalVotes(mock())).toBe(1500);
    expect(raisedUsd(mock())).toBe(700);
  });

  it("ranks shows by votes with a stable tie-break", () => {
    const m = mock();
    m.requested[4].votes = 500;
    expect(rankShows(m.requested).map((s) => s.id).slice(0, 2)).toEqual(["s0", "s4"]);
  });

  it("ranks topics by upvotes", () => {
    expect(rankTopics(mock().topics)[0].id).toBe("q0");
  });

  it("ranks fans by voters brought, then votes, then the earliest backer", () => {
    const fans = mock().fans;
    fans[1].recruited = 90;
    expect(rankFans(fans).map((f) => f.id).slice(0, 2)).toEqual(["f1", "f0"]);
  });

  it("computes statuses from the numbers", () => {
    const statuses = fanStatuses(mock().fans);
    expect(statuses.get("f0")).toEqual(["Most voters brought", "Earliest backer"]);
    expect(statuses.get("f2")).toEqual(["Most questions"]);
    expect(statuses.get("f3")).toEqual(["Top pledger"]);
    expect(statuses.get("f5")).toEqual([]);
  });

  it("builds the triad from the dossier and the mock layer", () => {
    expect(deriveTriad(research(), mock())).toEqual({
      conversations: { count: 6, latestShow: "Show 0", latestDate: "2026-09-01" },
      requested: { shows: 5, votes: 1500, topShow: "Show 0" },
      causes: { count: 2, funded: 2, raisedUsd: 700, campaigns: 2 },
      fans: {
        count: 300,
        top: [
          { id: "f0", name: "Fan 0" },
          { id: "f1", name: "Fan 1" },
          { id: "f2", name: "Fan 2" },
        ],
        leader: { name: "Fan 0", recruited: 90 },
      },
    });
  });

  it("counts only the causes a campaign funds", () => {
    const base = mock();
    const oneCause = { ...base, campaigns: base.campaigns.map((c) => ({ ...c, causeIndex: 0 })) };
    expect(deriveTriad(research(), oneCause).causes).toEqual({ count: 2, funded: 1, raisedUsd: 700, campaigns: 2 });
  });

  it("draws a sparkline inside its box", () => {
    const points = sparklinePoints([0, 5, 10], 100, 30)
      .split(" ")
      .map((p) => p.split(",").map(Number));
    expect(points).toEqual([
      [2, 28],
      [50, 15],
      [98, 2],
    ]);
  });

  it("sums the campaigns behind each cause", () => {
    expect(fundingForCause(mock().campaigns, 0)).toMatchObject({ raisedUsd: 400, goalUsd: 1000, backers: 12 });
    expect(fundingForCause(mock().campaigns, 1).campaigns.map((c) => c.id)).toEqual(["c1"]);
    expect(fundingForCause(mock().campaigns, 2).campaigns).toEqual([]);
  });

  it("counts distinct sources", () => {
    expect(sourceCount(research())).toBe(25);
  });

  it("puts quoted moments first and caps the list", () => {
    const appearances = research().appearances;
    expect(topMoments(appearances).map((m) => m.appearance.id)).toEqual(["ep-0", "ep-1", "ep-2", "ep-3"]);
    expect(topMoments(appearances, 2).map((m) => m.appearance.id)).toEqual(["ep-0", "ep-1"]);
  });

  it("ranks clips by their share counts", () => {
    const ranked = rankClips(research().clips, [10, 30, 20]);
    expect(ranked.map((r) => r.clip.id)).toEqual(["clip-1", "clip-2", "clip-0"]);
    expect(ranked.map((r) => r.shares)).toEqual([30, 20, 10]);
  });

  it("resolves the live feed's names", () => {
    expect(liveLines(mock())[0]).toEqual({ id: "e0", kind: "vote", fan: "Fan 0", show: "Show 0", amountUsd: null, text: null, minutesAgo: 0 });
  });

  it("summarises the last hour", () => {
    expect(lastHour(mock())).toEqual({ total: 9, votes: 3, pledges: 2, questions: 2, pledgedUsd: 100 });
  });
});

describe("mockIntegrityIssues", () => {
  it("passes the fixtures", () => {
    expect(mockIntegrityIssues(research(), mock())).toEqual([]);
  });

  it("catches a series larger than its votes", () => {
    const m = mock();
    m.requested[4].weekly = [50, 50, 50, 50, 50, 50, 50, 50];
    expect(mockIntegrityIssues(research(), m)).toContain("s4: its 8-week series (400) exceeds its votes (100)");
  });

  it("catches references to unknown fans and shows", () => {
    const m = mock();
    m.requested[0].backerIds = ["nobody"];
    m.live[0].showId = "s99";
    const issues = mockIntegrityIssues(research(), m);
    expect(issues).toContain("s0: unknown backer nobody");
    expect(issues).toContain("e0: unknown show s99");
  });

  it("catches impossible fan arithmetic", () => {
    const m = mock();
    m.fanCount = 5000;
    expect(mockIntegrityIssues(research(), m)).toContain("every fan casts at least one vote, so 5000 fans cannot cast only 1500 votes");
  });

  it("catches a tied status", () => {
    const m = mock();
    m.fans[4].questions = 9;
    expect(mockIntegrityIssues(research(), m)).toContain("exactly one fan should hold \"Most questions\"");
  });

  it("catches a feed that is not newest first", () => {
    const m = mock();
    m.live[0].minutesAgo = 5;
    m.live[1].minutesAgo = 0;
    expect(mockIntegrityIssues(research(), m)).toContain("e1: the feed must be newest first");
  });

  it("catches a pledge at or over its goal", () => {
    const m = mock();
    m.campaigns[0].pledgedUsd = 1000;
    expect(mockIntegrityIssues(research(), m)).toContain("c0: pledged must stay under the goal");
  });
});
