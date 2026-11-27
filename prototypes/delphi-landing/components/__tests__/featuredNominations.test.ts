import { FEATURED_NOMINATIONS, NOMINEES, type FeaturedNomination } from "../data";
import {
  GRID_MIN_VOTES,
  featuredTabs,
  formatVotes,
  gridNominations,
  sourceLabel,
  topicsOfKind,
} from "../logic";

const FEATURED_HANDLES = FEATURED_NOMINATIONS.map((n) => n.handle);

function make(over: Partial<FeaturedNomination> = {}): FeaturedNomination {
  return {
    handle: "x",
    name: "X",
    shortName: "X",
    imageUrl: "",
    votes: 1,
    showName: "Show",
    showSlug: "show",
    showImageUrl: "",
    href: "/podcasts/show/guests/x",
    comments: [],
    topics: [],
    ...over,
  };
}

describe("featuredTabs", () => {
  it("agrees with its own count: one comment is a Comment, not Comments", () => {
    const one = featuredTabs(
      make({
        comments: [{ name: "A", imageUrl: "", comment: "hi" }],
        topics: [
          { title: "q", votes: 0, source: "user", kind: "question" },
          { title: "t1", votes: 0, source: "user", kind: "topic" },
          { title: "t2", votes: 0, source: "user", kind: "topic" },
        ],
      })
    );
    expect(one.map((t) => `${t.label} ${t.count}`)).toEqual(["Comment 1", "Question 1", "Topics 2"]);
  });

  it("drops tabs with no rows, so a pill never leads to an empty panel", () => {
    const only = featuredTabs(make({ comments: [{ name: "A", imageUrl: "", comment: "hi" }] }));
    expect(only.map((t) => t.key)).toEqual(["comments"]);
  });

  it("keeps a fixed order regardless of which tabs a card can fill", () => {
    const all = featuredTabs(
      make({
        comments: [{ name: "A", imageUrl: "", comment: "hi" }],
        topics: [
          { title: "t", votes: 0, source: "user", kind: "topic" },
          { title: "q", votes: 0, source: "user", kind: "question" },
        ],
      })
    );
    expect(all.map((t) => t.key)).toEqual(["comments", "questions", "topics"]);
  });

  it("counts each kind separately rather than reporting the whole topic list", () => {
    const tabs = featuredTabs(
      make({
        topics: [
          { title: "q1", votes: 0, source: "user", kind: "question" },
          { title: "q2", votes: 0, source: "user", kind: "question" },
          { title: "t1", votes: 0, source: "user", kind: "topic" },
        ],
      })
    );
    expect(tabs.find((t) => t.key === "questions")?.count).toBe(2);
    expect(tabs.find((t) => t.key === "topics")?.count).toBe(1);
  });

  it("returns no tabs at all for a card with nothing filed", () => {
    expect(featuredTabs(make())).toEqual([]);
  });
});

describe("every shipped featured card", () => {
  it("can fill at least one tab, so no slide renders an empty detail column", () => {
    FEATURED_NOMINATIONS.forEach((n) => {
      expect(featuredTabs(n).length).toBeGreaterThan(0);
    });
  });

  it("links to a canonical slug guest URL, not a bare handle", () => {
    FEATURED_NOMINATIONS.forEach((n) => {
      expect(n.href).toMatch(/^\/podcasts\/[a-z0-9-]+\/guests\/[a-z0-9-]+$/);
    });
  });

  it("carries raw upstream image URLs, never an already-proxied one (g67)", () => {
    FEATURED_NOMINATIONS.forEach((n) => {
      expect(n.imageUrl).not.toContain("/api/v2/image-proxy");
      expect(n.showImageUrl).not.toContain("/api/v2/image-proxy");
    });
  });

  it("labels every row's source, so drafted rows are never passed off as filed", () => {
    FEATURED_NOMINATIONS.forEach((n) => {
      n.topics.forEach((t) => {
        expect(["ai", "user"]).toContain(t.source);
      });
    });
  });
});

describe("sourceLabel", () => {
  it("distinguishes a drafted row from one a fan filed", () => {
    expect(sourceLabel("ai")).toBe("Drafted by dLogos");
    expect(sourceLabel("user")).toBe("Filed by a fan");
  });
});

describe("topicsOfKind", () => {
  it("splits questions from topics", () => {
    const topics = [
      { title: "q", votes: 0, source: "user" as const, kind: "question" as const },
      { title: "t", votes: 0, source: "user" as const, kind: "topic" as const },
    ];
    expect(topicsOfKind(topics, "question").map((t) => t.title)).toEqual(["q"]);
    expect(topicsOfKind(topics, "topic").map((t) => t.title)).toEqual(["t"]);
  });
});

describe("formatVotes", () => {
  it("groups thousands with a pinned locale, so SSR and client agree", () => {
    expect(formatVotes(1185)).toBe("1,185");
    expect(formatVotes(9)).toBe("9");
  });
});

describe("gridNominations", () => {
  it("never repeats a nomination that is already featured above the grid", () => {
    gridNominations(NOMINEES, FEATURED_HANDLES, 6).forEach((n) => {
      expect(FEATURED_HANDLES).not.toContain(n.handle);
    });
  });

  it("fills all six cells, so the two-by-three grid has no hole in it", () => {
    expect(gridNominations(NOMINEES, FEATURED_HANDLES, 6)).toHaveLength(6);
  });

  it("prefers the vote floor while enough rows clear it", () => {
    gridNominations(NOMINEES, FEATURED_HANDLES, 6).forEach((n) =>
      expect(n.votes).toBeGreaterThanOrEqual(GRID_MIN_VOTES),
    );
    // The source data really does contain rows below the floor, so the
    // preference is doing work rather than passing everything through.
    expect(NOMINEES.some((n) => n.votes < GRID_MIN_VOTES)).toBe(true);
  });

  it("tops the grid up from below the floor rather than rendering it near-empty", () => {
    // The shape measured on testnet and prod on 2026-08-10, which is what the
    // hard floor turned into a two-card and a one-card section: a couple of
    // nominations above the floor and a tail of real ones below it.
    const thin = [
      { ...NOMINEES[0]!, handle: "a", votes: 31, showSlug: "s1" },
      { ...NOMINEES[0]!, handle: "b", votes: 20, showSlug: "s2" },
      { ...NOMINEES[0]!, handle: "c", votes: 15, showSlug: "s3" },
      { ...NOMINEES[0]!, handle: "d", votes: 15, showSlug: "s4" },
      { ...NOMINEES[0]!, handle: "e", votes: 14, showSlug: "s5" },
      { ...NOMINEES[0]!, handle: "f", votes: 12, showSlug: "s6" },
      { ...NOMINEES[0]!, handle: "g", votes: 12, showSlug: "s7" },
    ];
    const rows = gridNominations(thin, [], 6);
    expect(rows).toHaveLength(6);
    // The ones that clear the floor still come first.
    expect(rows.slice(0, 2).map((n) => n.handle)).toEqual(["a", "b"]);
  });

  it("still returns only what exists when the pool is smaller than the grid", () => {
    const two = [
      { ...NOMINEES[0]!, handle: "a", votes: 31, showSlug: "s1" },
      { ...NOMINEES[0]!, handle: "b", votes: 3, showSlug: "s2" },
    ];
    expect(gridNominations(two, [], 6)).toHaveLength(2);
  });

  it("preserves the caller's order instead of re-sorting by all-time votes", () => {
    // NOMINEES is deliberately NOT vote-sorted (real prod pull order) — this
    // catches a re-sort creeping back in, which would silently turn a
    // trending-ranked caller (lib/load-delphi-landing.ts's hotNominees) into
    // an all-time-strongest-first list.
    const qualifying = NOMINEES.filter((n) => n.votes >= GRID_MIN_VOTES);
    expect(qualifying.map((n) => n.votes)).not.toEqual(
      [...qualifying.map((n) => n.votes)].sort((a, b) => b - a),
    );
    expect(gridNominations(NOMINEES, [], 10).map((n) => n.handle)).toEqual(
      qualifying.slice(0, 10).map((n) => n.handle),
    );
  });

  it("keeps the same person twice when the shows differ, never twice for one show", () => {
    const dup = [
      { ...NOMINEES[0]!, handle: "dup", votes: 90, showSlug: "a" },
      { ...NOMINEES[0]!, handle: "dup", votes: 90, showSlug: "b" },
      { ...NOMINEES[0]!, handle: "dup", votes: 90, showSlug: "a" },
    ];
    expect(gridNominations(dup, [], 10)).toHaveLength(2);
  });
});
