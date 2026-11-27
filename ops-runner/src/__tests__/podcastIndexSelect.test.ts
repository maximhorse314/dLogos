// ops-runner/src/__tests__/podcastIndexSelect.test.ts
import { bestChartPositions, parseAppleChart, proposeTrackedSet, type ProposalPodcast } from "../podcastIndex/tracking/select";

const pod = (id: string, feed: string | null = `https://feeds.example/${id}`): ProposalPodcast => ({
  podcastId: id,
  name: `Show ${id}`,
  feedUrl: feed,
});

describe("parseAppleChart", () => {
  it("reads the iTunes RSS JSON entries in order", () => {
    const json = { feed: { entry: [{ id: { attributes: { "im:id": "360084272" } } }, { id: { attributes: { "im:id": "1434243584" } } }] } };
    expect(parseAppleChart(json)).toEqual([360084272, 1434243584]);
  });

  it("returns an empty list for a malformed payload", () => {
    expect(parseAppleChart({ nope: true })).toEqual([]);
    expect(parseAppleChart(null)).toEqual([]);
  });
});

describe("bestChartPositions", () => {
  it("keeps each show's best (lowest) position across charts", () => {
    const best = bestChartPositions([[1, 2, 3], [3, 1]]);
    expect(best.get(1)).toBe(1);
    expect(best.get(3)).toBe(1);
    expect(best.get(2)).toBe(2);
  });
});

describe("proposeTrackedSet", () => {
  it("puts pinned first, then nomination demand up to its slots, then chart fill to the total", () => {
    const r = proposeTrackedSet({
      pinned: [pod("p1"), pod("p2")],
      demand: [{ podcast: pod("d1"), voters: 5 }, { podcast: pod("d2"), voters: 50 }, { podcast: pod("p1"), voters: 99 }],
      chart: [{ podcast: pod("c2"), bestPosition: 9 }, { podcast: pod("c1"), bestPosition: 2 }, { podcast: pod("d2"), bestPosition: 1 }],
      demandSlots: 2,
      total: 5,
    });
    expect(r.tracked.map((t) => [t.podcastId, t.reason, t.rank])).toEqual([
      ["p1", "manual", 1],
      ["p2", "manual", 2],
      ["d2", "nominations", 3],
      ["d1", "nominations", 4],
      ["c1", "chart", 5],
    ]);
  });

  it("skips shows with no feed and reports them, without using a slot", () => {
    const r = proposeTrackedSet({
      pinned: [],
      demand: [{ podcast: pod("d1", null), voters: 9 }, { podcast: pod("d2"), voters: 1 }],
      chart: [],
      demandSlots: 1,
      total: 10,
    });
    expect(r.tracked.map((t) => t.podcastId)).toEqual(["d2"]);
    expect(r.skippedNoFeed).toEqual(["Show d1"]);
  });
});
