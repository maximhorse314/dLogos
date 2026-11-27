import {
  ACTIVITY_TABS,
  LIVE_WINDOW_MS,
  initialsOfName,
  isTabLive,
  relativeAge,
  rowsForTab,
  verbFor,
} from "../signalLogic";
import { ACTIVITY_ROWS, SNAPSHOT_AT, STATS_COMMUNITY, STATS_DIRECTORY } from "../signalData";
import type { ActivityRow } from "../signalData";

const row = (over: Partial<ActivityRow>): ActivityRow => ({
  id: "id",
  kind: "vote",
  actorName: "Jane Doe",
  actorImage: "",
  target: "Someone",
  podcastName: "A Show",
  href: "/podcasts/a-show",
  createdAt: SNAPSHOT_AT,
  ...over,
});

const minus = (ms: number) => new Date(Date.parse(SNAPSHOT_AT) - ms).toISOString();

describe("relativeAge", () => {
  it("resolves against the snapshot, not the wall clock", () => {
    // Frozen input + frozen reference => frozen output, whenever this runs.
    expect(relativeAge(minus(3 * 86400000), SNAPSHOT_AT)).toBe("3d ago");
    expect(relativeAge(minus(3 * 86400000), SNAPSHOT_AT)).toBe("3d ago");
  });

  it("steps through the units without skipping one", () => {
    expect(relativeAge(minus(30000), SNAPSHOT_AT)).toBe("just now");
    expect(relativeAge(minus(5 * 60000), SNAPSHOT_AT)).toBe("5m ago");
    expect(relativeAge(minus(3 * 3600000), SNAPSHOT_AT)).toBe("3h ago");
    expect(relativeAge(minus(9 * 86400000), SNAPSHOT_AT)).toBe("9d ago");
    expect(relativeAge(minus(70 * 86400000), SNAPSHOT_AT)).toBe("2mo ago");
    expect(relativeAge(minus(400 * 86400000), SNAPSHOT_AT)).toBe("1y ago");
  });

  it("never rounds down into a friendlier unit at a boundary", () => {
    // 29d must not become "0mo"; 45d must not become "1mo ago" early.
    expect(relativeAge(minus(29 * 86400000), SNAPSHOT_AT)).toBe("29d ago");
    expect(relativeAge(minus(45 * 86400000), SNAPSHOT_AT)).toBe("1mo ago");
  });

  it("degrades instead of throwing on junk", () => {
    expect(relativeAge("not-a-date", SNAPSHOT_AT)).toBe("");
    expect(relativeAge(new Date(Date.parse(SNAPSHOT_AT) + 5000).toISOString(), SNAPSHOT_AT)).toBe(
      "just now"
    );
  });
});

describe("isTabLive", () => {
  it("is earned, not decorative", () => {
    const fresh = [row({ createdAt: minus(3600000) })];
    const stale = [row({ createdAt: minus(60 * 86400000) })];
    expect(isTabLive(fresh, "all", SNAPSHOT_AT)).toBe(true);
    expect(isTabLive(stale, "all", SNAPSHOT_AT)).toBe(false);
  });

  it("is decided per tab, so one fresh vote cannot vouch for stale questions", () => {
    const rows = [
      row({ kind: "vote", createdAt: minus(3600000) }),
      row({ kind: "question", createdAt: minus(90 * 86400000) }),
    ];
    expect(isTabLive(rows, "vote", SNAPSHOT_AT)).toBe(true);
    expect(isTabLive(rows, "question", SNAPSHOT_AT)).toBe(false);
    // "All" is live because its freshest row is, which is the honest reading.
    expect(isTabLive(rows, "all", SNAPSHOT_AT)).toBe(true);
  });

  it("uses the freshest row, not the first", () => {
    const rows = [row({ createdAt: minus(90 * 86400000) }), row({ createdAt: minus(60000) })];
    expect(isTabLive(rows, "all", SNAPSHOT_AT)).toBe(true);
  });

  it("holds exactly at the window edge and fails past it", () => {
    expect(isTabLive([row({ createdAt: minus(LIVE_WINDOW_MS) })], "all", SNAPSHOT_AT)).toBe(true);
    expect(isTabLive([row({ createdAt: minus(LIVE_WINDOW_MS + 1000) })], "all", SNAPSHOT_AT)).toBe(
      false
    );
  });

  it("an empty tab is never live", () => {
    expect(isTabLive([], "all", SNAPSHOT_AT)).toBe(false);
    expect(isTabLive([row({ kind: "vote" })], "topic", SNAPSHOT_AT)).toBe(false);
  });
});

describe("rowsForTab", () => {
  it("passes everything through on All and filters otherwise", () => {
    const rows = [row({ kind: "vote" }), row({ kind: "question" }), row({ kind: "topic" })];
    expect(rowsForTab(rows, "all")).toHaveLength(3);
    expect(rowsForTab(rows, "question")).toHaveLength(1);
    expect(rowsForTab(rows, "question")[0]!.kind).toBe("question");
  });
});

describe("initialsOfName", () => {
  it("is code-point safe", () => {
    // Array.from, not charAt: charAt(0) on an astral glyph yields a lone
    // surrogate, which renders as a replacement character.
    expect(initialsOfName("🥥 Kirsche")).toBe("🥥K");
    expect(initialsOfName("Brian Lowenstein")).toBe("BL");
    expect(initialsOfName("Cher")).toBe("C");
    expect(initialsOfName("   ")).toBe("?");
  });
});

describe("verbFor", () => {
  it("gives each kind its own verb", () => {
    const verbs = (["vote", "question", "topic", "pledge"] as const).map(verbFor);
    expect(new Set(verbs).size).toBe(4);
    expect(verbFor("vote")).toBe("Voted");
  });

  it("labels a topic row as a noun chip, matching the nominate flow (QA-18)", () => {
    expect(verbFor("topic")).toBe("Topic");
  });
});

describe("the snapshot itself", () => {
  /**
   * RESTATED, not relaxed (P6a U5).
   *
   * This used to assert that EVERY tab has snapshot rows. P6a adds a Pledges tab,
   * and the snapshot cannot carry a pledge row: saving is off, zero pledges have
   * ever been recorded, and a frozen snapshot inventing money would be exactly
   * the fabricated-platform-metric class this band was built to avoid.
   *
   * So the rule becomes: every tab the snapshot CAN speak for carries real rows,
   * and the pledge tab is exempt BY NAME with that reason. The band's own LIVE
   * rule already covers what an empty tab shows -- it derives the pill per tab, so
   * a Pledges tab with nothing in it says so rather than wearing a badge, which
   * `signalPledge.test.ts` pins.
   */
  const SNAPSHOT_EXEMPT_TABS = new Set(["pledge"]);

  it("carries real rows for every tab the snapshot can speak for", () => {
    for (const t of ACTIVITY_TABS) {
      if (SNAPSHOT_EXEMPT_TABS.has(t.key)) continue;
      expect(rowsForTab(ACTIVITY_ROWS, t.key).length).toBeGreaterThan(0);
    }
  });

  it("carries NO invented pledge rows, which is the reason for that exemption", () => {
    expect(rowsForTab(ACTIVITY_ROWS, "pledge")).toHaveLength(0);
  });

  it("is ordered newest first, so slicing the top N means the most recent N", () => {
    const times = ACTIVITY_ROWS.map((r) => Date.parse(r.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });

  it("has no row dated after the snapshot", () => {
    const cutoff = Date.parse(SNAPSHOT_AT);
    expect(ACTIVITY_ROWS.every((r) => Date.parse(r.createdAt) <= cutoff)).toBe(true);
  });

  it("gives every row a usable link and a distinct id", () => {
    expect(ACTIVITY_ROWS.every((r) => r.href.startsWith("/podcasts/"))).toBe(true);
    expect(new Set(ACTIVITY_ROWS.map((r) => r.id)).size).toBe(ACTIVITY_ROWS.length);
  });

  it("marks exactly the two counters that no data source backs", () => {
    const unbacked = [...STATS_COMMUNITY, ...STATS_DIRECTORY].filter((s) => !s.backed);
    expect(unbacked.map((s) => s.label).sort()).toEqual(["Active fans", "Podcasts"]);
  });
});
