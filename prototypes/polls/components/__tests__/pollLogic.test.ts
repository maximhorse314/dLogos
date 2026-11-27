import { POLLS, POLLS_COPY, SNAPSHOT_AT } from "../data";
import {
  applyFilters,
  askerOptions,
  CLOSING_SOON_DAYS,
  closedLine,
  closesLine,
  daysLeft,
  displayVotes,
  filterPolls,
  formatVotes,
  leadIndex,
  matchesQuery,
  POLL_KINDS,
  resultLine,
  tallyLine,
} from "../pollLogic";
import type { Poll } from "../types";

const pollAt = (closesAt: string, resolved = false): Poll => ({
  id: "x",
  kind: "format",
  by: "Test",
  question: "Q?",
  stake: "S.",
  options: [
    { label: "A", pct: 60 },
    { label: "B", pct: 40 },
  ],
  votes: 10,
  closesAt,
  resolved,
});

describe("poll data invariants", () => {
  it("has unique ids", () => {
    expect(new Set(POLLS.map((p) => p.id)).size).toBe(POLLS.length);
  });

  it("option shares sum to exactly 100 on every poll", () => {
    for (const p of POLLS) {
      const sum = p.options.reduce((s, o) => s + o.pct, 0);
      expect({ id: p.id, sum }).toEqual({ id: p.id, sum: 100 });
    }
  });

  it("every poll offers two to four options", () => {
    for (const p of POLLS) {
      expect(p.options.length).toBeGreaterThanOrEqual(2);
      expect(p.options.length).toBeLessThanOrEqual(4);
    }
  });

  it("resolved polls carry an outcome and mark exactly the top option as won", () => {
    for (const p of POLLS.filter((x) => x.resolved)) {
      expect(p.outcome).toBeTruthy();
      const winners = p.options.filter((o) => o.won);
      expect(winners).toHaveLength(1);
      expect(winners[0].pct).toBe(Math.max(...p.options.map((o) => o.pct)));
    }
  });

  it("open polls close on or after the snapshot; resolved polls closed before it", () => {
    for (const p of POLLS) {
      if (p.resolved) {
        expect(p.closesAt < SNAPSHOT_AT).toBe(true);
        expect(daysLeft(p)).toBe(0);
      } else {
        expect(p.closesAt >= SNAPSHOT_AT).toBe(true);
      }
    }
  });

  it("only resolved polls carry won flags or outcomes", () => {
    for (const p of POLLS.filter((x) => !x.resolved)) {
      expect(p.outcome).toBeUndefined();
      expect(p.options.some((o) => o.won)).toBe(false);
    }
  });

  it("attributes polls to shows or editorial, never a bare personal name with a handle", () => {
    for (const p of POLLS) {
      expect(p.by.length).toBeGreaterThan(0);
      expect(p.by).not.toMatch(/@/);
    }
  });

  it("every poll carries a kind the type filter offers", () => {
    const keys = POLL_KINDS.map((k) => k.key);
    for (const p of POLLS) expect(keys).toContain(p.kind);
  });
});

describe("copy register", () => {
  const strings = [
    ...Object.values(POLLS_COPY),
    ...POLLS.flatMap((p) => [p.question, p.stake, p.by, p.outcome ?? "", ...p.options.map((o) => o.label)]),
  ];

  it("contains no em or en dashes anywhere", () => {
    for (const t of strings) expect(t).not.toMatch(/[—–]/);
  });

  it("contains no exclamation marks or hype filler", () => {
    for (const t of strings) {
      expect(t).not.toMatch(/!/);
      expect(t).not.toMatch(/\b(seamless|amazing|powerful|simply|easily|effortless)\b/i);
    }
  });

  it("keeps every stake to one short clause", () => {
    for (const p of POLLS) {
      expect(p.stake.split(/\s+/).length).toBeLessThanOrEqual(12);
    }
  });
});

describe("pollLogic", () => {
  it("counts days against the frozen snapshot", () => {
    expect(daysLeft(pollAt(SNAPSHOT_AT))).toBe(0);
    expect(daysLeft(pollAt("2026-08-06"))).toBe(1);
    expect(daysLeft(pollAt("2026-08-09"))).toBe(4);
    expect(daysLeft(pollAt("2026-07-19", true))).toBe(0);
  });

  it("phrases the close line by distance", () => {
    expect(closesLine(pollAt(SNAPSHOT_AT))).toBe("Closes today");
    expect(closesLine(pollAt("2026-08-06"))).toBe("Closes tomorrow");
    expect(closesLine(pollAt("2026-08-09"))).toBe("Closes in 4 days");
  });

  it("pins the closed date to en-US", () => {
    expect(closedLine(pollAt("2026-07-19", true))).toBe("Closed Jul 19");
  });

  it("filters tabs from the same list the tally counts", () => {
    expect(filterPolls(POLLS, "all")).toHaveLength(9);
    expect(filterPolls(POLLS, "live")).toHaveLength(7);
    expect(filterPolls(POLLS, "decided")).toHaveLength(2);
    const closing = filterPolls(POLLS, "closing");
    expect(closing.map((p) => p.id).sort()).toEqual(["lily-open", "saylor-mic"]);
    for (const p of closing) {
      expect(p.resolved).toBeUndefined();
      expect(daysLeft(p)).toBeLessThanOrEqual(CLOSING_SOON_DAYS);
    }
    expect(tallyLine(POLLS)).toBe("7 open · 2 decided");
  });

  it("matches a query against question, options, asker and stake, case-insensitively", () => {
    const push = POLLS.find((p) => p.id === "jre-push")!;
    expect(matchesQuery(push, "SAYLOR")).toBe(true); // an option label
    expect(matchesQuery(push, "rogan")).toBe(true); // the asker
    expect(matchesQuery(push, "featured slot")).toBe(true); // the stake
    expect(matchesQuery(push, "kubernetes")).toBe(false);
    expect(matchesQuery(push, "  ")).toBe(true); // blank narrows nothing
  });

  it("composes tab, show, kind and query filters", () => {
    const base = { tab: "all" as const, query: "", show: null, kind: null };
    expect(applyFilters(POLLS, { ...base, query: "saylor" }).map((p) => p.id).sort()).toEqual([
      "jre-push",
      "saylor-format",
      "saylor-mic",
    ]);
    expect(applyFilters(POLLS, { ...base, show: "Lex Fridman Podcast" }).map((p) => p.id)).toEqual([
      "lex-length",
    ]);
    expect(applyFilters(POLLS, { ...base, kind: "cause" }).map((p) => p.id).sort()).toEqual([
      "cause-spotlight",
      "jre-cause",
    ]);
    // Composition: a live-tab cause search for a decided poll finds nothing.
    expect(applyFilters(POLLS, { tab: "live", query: "routed", show: null, kind: "cause" })).toHaveLength(0);
  });

  it("offers each asker once, in data order", () => {
    const askers = askerOptions(POLLS);
    expect(new Set(askers).size).toBe(askers.length);
    expect(askers[0]).toBe("The Joe Rogan Experience");
    expect(askers).toContain("dLogos editorial");
  });

  it("phrases the narrowed count", () => {
    expect(resultLine(3, 9)).toBe("3 of 9 polls");
  });

  it("finds the leading option", () => {
    const push = POLLS.find((p) => p.id === "jre-push")!;
    expect(leadIndex(push.options)).toBe(0);
    expect(leadIndex([{ label: "a", pct: 10 }, { label: "b", pct: 90 }])).toBe(1);
  });

  it("adds this session's vote to the displayed count", () => {
    const p = pollAt("2026-08-09");
    expect(displayVotes(p, false)).toBe(10);
    expect(displayVotes(p, true)).toBe(11);
    expect(formatVotes(1841)).toBe("1,841");
  });
});
