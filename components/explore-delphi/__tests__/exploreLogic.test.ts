import {
  dedupeRising,
  filterNominations,
  formatCount,
  gridCount,
  gridTitle,
  initialsOf,
  isNarrowed,
  plural,
  shelfFor,
  sortNominations,
  toggleFacet,
  topTagsByCount,
} from "../exploreLogic";
import type { ExploreNomination } from "../types";

function mk(id: string, over: Partial<ExploreNomination> = {}): ExploreNomination {
  return {
    id,
    podcastId: `pid-${id}`,
    guest: `Guest ${id}`,
    guestImage: null,
    xHandle: `handle_${id}`,
    podcast: `Show ${id}`,
    podcastSlug: `show-${id}`,
    podcastImage: null,
    votes: 0,
    votes7d: 0,
    tags: [],
    domains: [],
    href: `/podcasts/show-${id}/guests/handle_${id}`,
    ...over,
  };
}

describe("formatCount / plural", () => {
  it("pins en-US grouping so SSR and client agree", () => {
    expect(formatCount(1234)).toBe("1,234");
  });

  it("pluralizes on exactly one", () => {
    expect(plural("vote", 1)).toBe("vote");
    expect(plural("vote", 0)).toBe("votes");
    expect(plural("vote", 2)).toBe("votes");
  });
});

describe("initialsOf", () => {
  it("takes code points, not UTF-16 units, so astral names don't break", () => {
    expect(initialsOf("𝔸bel Tesfaye")).toBe("𝔸T");
  });

  it("drops a leading 'The' so shows initial on the name", () => {
    expect(initialsOf("The Joe Rogan Experience")).toBe("JR");
  });
});

describe("filterNominations", () => {
  const rows = [
    mk("a", { guest: "Ada Lovelace", domains: ["Technology"] }),
    mk("b", { podcast: "Deep Science Hour", domains: ["Science"] }),
    mk("c", { domains: ["Technology", "Science"] }),
  ];

  it("treats an empty tag facet as no constraint, not match-nothing", () => {
    expect(filterNominations(rows, { query: "", tags: [] })).toHaveLength(3);
  });

  it("matches a nomination when its show carries any selected domain", () => {
    const out = filterNominations(rows, { query: "", tags: ["Science"] });
    expect(out.map((n) => n.id)).toEqual(["b", "c"]);
  });

  it("searches guest and show names case-insensitively", () => {
    const out = filterNominations(rows, { query: "  ADA ", tags: [] });
    expect(out.map((n) => n.id)).toEqual(["a"]);
  });
});

describe("sortNominations", () => {
  it("trending sorts on the real 7-day count, all-time votes as tiebreak", () => {
    const rows = [
      mk("a", { votes7d: 2, votes: 10 }),
      mk("b", { votes7d: 9, votes: 5 }),
      mk("c", { votes7d: 2, votes: 90 }),
    ];
    expect(sortNominations(rows, "trending").map((n) => n.id)).toEqual(["b", "c", "a"]);
  });

  it("most sorts on all-time votes", () => {
    const rows = [mk("a", { votes: 10 }), mk("b", { votes: 90 })];
    expect(sortNominations(rows, "most").map((n) => n.id)).toEqual(["b", "a"]);
  });

  it("is deterministic on full ties (falls through to id)", () => {
    const rows = [mk("b"), mk("a")];
    expect(sortNominations(rows, "trending").map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("new preserves the server's creation-date order instead of re-ranking by votes", () => {
    const rows = [mk("a", { votes: 1 }), mk("b", { votes: 90 }), mk("c", { votes: 5 })];
    expect(sortNominations(rows, "new").map((n) => n.id)).toEqual(["a", "b", "c"]);
  });
});

describe("grid copy", () => {
  it("echoes a search query as the title", () => {
    expect(gridTitle("trending", " ada ")).toBe("\"ada\"");
    expect(gridTitle("trending", "")).toBe("Trending now");
    expect(gridTitle("most", "")).toBe("Most voted");
    expect(gridTitle("new", "")).toBe("New nominations");
  });

  it("says results only when something narrows the set", () => {
    expect(gridCount(5, false)).toBe("5 nominations");
    expect(gridCount(1, true)).toBe("1 result");
  });
});

describe("filter state", () => {
  it("a non-default sort never counts as narrowing (sort is a toggle)", () => {
    expect(isNarrowed({ sort: "most", tags: [], query: "" })).toBe(false);
    expect(isNarrowed({ sort: "trending", tags: ["science"], query: "" })).toBe(true);
    expect(isNarrowed({ sort: "most", tags: [], query: "ada" })).toBe(true);
  });

  it("toggleFacet adds then removes", () => {
    expect(toggleFacet(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleFacet(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("shelfFor", () => {
  it("hides a shelf under the minimum instead of rendering two lonely cards", () => {
    const rows = [
      mk("a", { domains: ["Science"], votes7d: 1 }),
      mk("b", { domains: ["Science"], votes7d: 5 }),
    ];
    expect(shelfFor(rows, "Science", "trending")).toEqual([]);
    const three = [...rows, mk("c", { domains: ["Science"], votes7d: 3 })];
    expect(shelfFor(three, "Science", "trending").map((n) => n.id)).toEqual(["b", "c", "a"]);
  });
});

describe("topTagsByCount", () => {
  it("ranks by real count, not input order", () => {
    const tags = [
      { slug: "tech", label: "Technology", count: 0 },
      { slug: "sci", label: "Science", count: 5 },
      { slug: "biz", label: "Business", count: 2 },
    ];
    expect(topTagsByCount(tags, 2).map((t) => t.slug)).toEqual(["sci", "biz"]);
  });

  it("breaks ties alphabetically by label", () => {
    const tags = [
      { slug: "z", label: "Zeta", count: 3 },
      { slug: "a", label: "Alpha", count: 3 },
    ];
    expect(topTagsByCount(tags, 2).map((t) => t.slug)).toEqual(["a", "z"]);
  });

  it("does not mutate the input array", () => {
    const tags = [
      { slug: "a", label: "A", count: 1 },
      { slug: "b", label: "B", count: 9 },
    ];
    topTagsByCount(tags, 2);
    expect(tags.map((t) => t.slug)).toEqual(["a", "b"]);
  });
});

describe("dedupeRising", () => {
  it("removes faces already visible in the grid and hides a thin remainder", () => {
    const rising = [mk("a"), mk("b"), mk("c"), mk("d")];
    expect(dedupeRising(rising, ["a"]).map((n) => n.id)).toEqual(["b", "c", "d"]);
    expect(dedupeRising(rising, ["a", "b"])).toEqual([]);
  });
});
