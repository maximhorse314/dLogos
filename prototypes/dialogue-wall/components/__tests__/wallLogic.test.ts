import { NOMINEES } from "@/prototypes/delphi-landing/components/data";
import { LOW_RES_WALL_EXCLUDE } from "@/prototypes/delphi-landing/components/logic";
import {
  FALLBACK_CARDS,
  FILTERABLE_TOPICS,
  LIVE_MIN_VOTES,
  LIVE_NAME_TOPICS,
  type WallCard,
  type WallTopic,
} from "../data";
import {
  MIN_CARDS_PER_COLUMN,
  categoryOf,
  columnDirection,
  columnDuration,
  filterCards,
  formatCount,
  initialsOf,
  mapLiveNominations,
  matchesQuery,
  normalizeHandle,
  plural,
  resultLabel,
  shuffleWithSeed,
  toColumns,
} from "../wallLogic";

const card = (over: Partial<WallCard> & { id: string }): WallCard => ({
  podcastId: "pod-1",
  guest: "A Person",
  guestImage: null,
  xHandle: "aperson",
  podcast: "A Show",
  podcastSlug: "a-show",
  podcastImage: null,
  votes: 100,
  href: "/podcasts/a-show/guests/a-person",
  topic: "Culture",
  ...over,
});

const liveRow = (over: Record<string, unknown> = {}) => ({
  votes_count: 100,
  nominee: {
    slug: "a-person-1234",
    x_handle: "@APerson",
    first_name: "A",
    last_name: "Person",
    image_url: "https://img/a.jpg",
  },
  podcast: {
    id: "11111111-1111-1111-1111-111111111111",
    name: "A Show",
    slug: "a-show-1234",
    image_url: "https://img/s.jpg",
  },
  ...over,
});

describe("the wall is nominations only", () => {
  /**
   * The whole surface rests on this: every card is a real open nomination, so
   * every card can state a real count and its vote button really votes. There
   * is no second card kind any more.
   */
  it("gives every fallback card a real count and a real nomination link", () => {
    expect(FALLBACK_CARDS.length).toBeGreaterThan(0);
    for (const c of FALLBACK_CARDS) {
      expect(c.votes).toBeGreaterThanOrEqual(LIVE_MIN_VOTES);
      expect(c.href).toMatch(/^\/podcasts\/[^/]+\/guests\/[^/]+$/);
      expect(c.guest.length).toBeGreaterThan(0);
      expect(c.podcast.length).toBeGreaterThan(0);
    }
  });

  it("surfaces each person once, even when nominated for two shows", () => {
    const names = FALLBACK_CARDS.map((c) => c.guest);
    expect(new Set(names).size).toBe(names.length);
  });

  it("opens on the strongest real standing", () => {
    const votes = FALLBACK_CARDS.map((c) => c.votes);
    expect(votes).toEqual([...votes].sort((a, b) => b - a));
  });

  /**
   * A topic key that matches nobody does not throw — the card just loses its
   * editorial category and silently takes a mock one. This map was handle-keyed
   * once and four of nine keys were wrong.
   */
  it("maps every editorial category onto a person who exists", () => {
    const names = new Set(NOMINEES.map((n) => n.name));
    for (const name of Object.keys(LIVE_NAME_TOPICS)) {
      expect(names.has(name)).toBe(true);
    }
  });

  it("carries every eligible nomination into the fallback", () => {
    const eligible = NOMINEES.filter(
      (n) => n.votes >= LIVE_MIN_VOTES && !LOW_RES_WALL_EXCLUDE.has(n.handle)
    );
    const surfaced = new Set(FALLBACK_CARDS.map((c) => c.guest));
    for (const n of eligible) expect(surfaced.has(n.name)).toBe(true);
  });
});

describe("mapLiveNominations", () => {
  it("builds a votable card from a real row", () => {
    const [c] = mapLiveNominations([liveRow()]);
    expect(c).toMatchObject({
      podcastId: "11111111-1111-1111-1111-111111111111",
      guest: "A Person",
      xHandle: "aperson",
      votes: 100,
      href: "/podcasts/a-show-1234/guests/a-person-1234",
    });
    // The id is the vote key the card and the hook share.
    expect(c?.id).toBe("11111111-1111-1111-1111-111111111111:aperson");
  });

  /**
   * The vote chokepoint needs a podcast UUID and an x_handle. A card missing
   * either would render a Vote button that cannot write anything, which is
   * worse than not showing the card at all.
   */
  it("drops rows that could not actually vote", () => {
    expect(mapLiveNominations([liveRow({ podcast: { name: "S", slug: "s" } })])).toEqual([]);
    expect(
      mapLiveNominations([
        liveRow({ nominee: { slug: "x", first_name: "A", last_name: "B", x_handle: null } }),
      ])
    ).toEqual([]);
  });

  it("drops rows it cannot state truthfully", () => {
    expect(mapLiveNominations([liveRow({ votes_count: 3 })])).toEqual([]);
    expect(mapLiveNominations([liveRow({ podcast: null })])).toEqual([]);
    expect(mapLiveNominations([liveRow({ nominee: null })])).toEqual([]);
  });

  /** The API returns "null" as a literal surname for single-name accounts. */
  it("does not render a literal null in a name", () => {
    const [c] = mapLiveNominations([
      liveRow({
        nominee: { slug: "jwr-1", x_handle: "@jwr", first_name: "JWR", last_name: "null" },
      }),
    ]);
    expect(c?.guest).toBe("JWR");
  });

  it("keeps one pairing per person, the best-supported one", () => {
    const cards = mapLiveNominations([
      liveRow({ votes_count: 40, podcast: { id: "p-b", name: "Show B", slug: "b" } }),
      liveRow({ votes_count: 90, podcast: { id: "p-a", name: "Show A", slug: "a" } }),
    ]);
    expect(cards.length).toBe(1);
    expect(cards[0]?.podcast).toBe("Show A");
  });

  it("falls back to top_podcast_id when the podcast object has no id", () => {
    const [c] = mapLiveNominations([
      liveRow({ top_podcast_id: "fallback-id", podcast: { name: "S", slug: "s" } }),
    ]);
    expect(c?.podcastId).toBe("fallback-id");
  });
});

describe("normalizeHandle", () => {
  it("produces the canonical form the vote chokepoint expects", () => {
    expect(normalizeHandle("@Saylor")).toBe("saylor");
    expect(normalizeHandle("saylor")).toBe("saylor");
    expect(normalizeHandle(null)).toBe("");
  });
});

describe("categoryOf", () => {
  it("uses the real editorial category when there is one", () => {
    expect(categoryOf(card({ id: "x", topic: "Sport" }))).toBe("Sport");
  });

  it("falls back to a mock category so every card carries one", () => {
    const c = card({ id: "live-someone" });
    delete (c as { topic?: string }).topic;
    expect(FILTERABLE_TOPICS).toContain(categoryOf(c));
  });

  /**
   * Hashed, not random: the two copies of a drifting column render the same
   * card twice, and a card showing a different category in each copy would
   * read as two different nominations.
   */
  it("gives the same card the same category every time", () => {
    const c = card({ id: "live-stable" });
    delete (c as { topic?: string }).topic;
    expect(categoryOf(c)).toBe(categoryOf(c));
  });

  it("never falls back to All, which is a filter and not a category", () => {
    for (let i = 0; i < 60; i++) {
      const c = card({ id: `live-row-${i}` });
      delete (c as { topic?: string }).topic;
      expect(categoryOf(c)).not.toBe("All");
    }
  });

  /**
   * The chip and the pill have to read the same value, or a card labelled
   * Sport would vanish under the Sport pill.
   */
  it("filters on the category the card actually shows", () => {
    const c = card({ id: "live-unclassified" });
    delete (c as { topic?: string }).topic;
    const shown = categoryOf(c);
    expect(filterCards([c], shown as WallTopic, "")).toEqual([c]);
    const other = FILTERABLE_TOPICS.find((t) => t !== shown) as WallTopic;
    expect(filterCards([c], other, "")).toEqual([]);
  });
});

describe("matchesQuery", () => {
  it("matches the guest, the show, and the category", () => {
    const c = card({ id: "x", guest: "Werner Herzog", podcast: "Lex Fridman Podcast" });
    expect(matchesQuery(c, "herzog")).toBe(true);
    expect(matchesQuery(c, "lex")).toBe(true);
    expect(matchesQuery(c, "culture")).toBe(true);
    expect(matchesQuery(c, "bitcoin")).toBe(false);
  });

  it("treats an empty or whitespace query as no constraint", () => {
    expect(matchesQuery(card({ id: "x" }), "   ")).toBe(true);
  });
});

describe("toColumns", () => {
  const many = Array.from({ length: 12 }, (_, i) => card({ id: `c${i}` }));

  it("round-robins so every column carries a mix", () => {
    const cols = toColumns(many, 3);
    expect(cols.length).toBe(3);
    expect(cols[0]?.map((c) => c.id)).toEqual(["c0", "c3", "c6", "c9"]);
  });

  it("keeps every card", () => {
    expect(toColumns(many, 4).flat().length).toBe(12);
  });

  /**
   * A one-card column completes its loop in a couple of seconds and reads as a
   * flicker, so a thin result set gets fewer columns rather than thin ones.
   */
  it("caps columns so none falls below the minimum card count", () => {
    const cols = toColumns(many.slice(0, 4), 4);
    expect(cols.length).toBe(2);
    for (const col of cols) expect(col.length).toBeGreaterThanOrEqual(MIN_CARDS_PER_COLUMN - 1);
  });

  it("returns a single column on the narrow layout, in order", () => {
    expect(toColumns(many, 1).length).toBe(1);
    expect(toColumns(many, 1)[0]?.map((c) => c.id)).toEqual(many.map((c) => c.id));
  });

  it("returns no columns for no cards", () => {
    expect(toColumns([], 3)).toEqual([]);
  });
});

describe("column drift", () => {
  it("alternates direction so neighbours never scroll as one slab", () => {
    expect(columnDirection(0)).toBe("up");
    expect(columnDirection(1)).toBe("down");
  });

  it("scales duration with the card count", () => {
    expect(columnDuration(6, 10)).toBe(60);
    expect(columnDuration(9, 10)).toBe(90);
  });

  it("floors the duration so a short column cannot spin", () => {
    expect(columnDuration(1, 10)).toBe(20);
  });
});

describe("shuffleWithSeed", () => {
  const items = Array.from({ length: 20 }, (_, i) => i);

  it("keeps every item exactly once", () => {
    expect([...shuffleWithSeed(items, 7)].sort((a, b) => a - b)).toEqual(items);
  });

  it("is deterministic for a seed, so a re-render cannot reshuffle the wall", () => {
    expect(shuffleWithSeed(items, 7)).toEqual(shuffleWithSeed(items, 7));
  });

  it("actually reorders, and differently for a different seed", () => {
    expect(shuffleWithSeed(items, 7)).not.toEqual(items);
    expect(shuffleWithSeed(items, 7)).not.toEqual(shuffleWithSeed(items, 8));
  });

  it("does not mutate its input", () => {
    const original = [...items];
    shuffleWithSeed(items, 3);
    expect(items).toEqual(original);
  });
});

describe("labels", () => {
  it("agrees with its own count", () => {
    expect(formatCount(1185)).toBe("1,185");
    expect(plural("Vote", 1)).toBe("Vote");
    expect(plural("Vote", 2)).toBe("Votes");
    expect(resultLabel(1)).toBe("1 nomination");
    expect(resultLabel(3)).toBe("3 nominations");
  });

  it("takes initials by code point, so combined glyphs never break", () => {
    expect(initialsOf("Werner Herzog")).toBe("WH");
    expect(initialsOf("MrBeast")).toBe("M");
    expect(initialsOf("José Andrés")).toBe("JA");
  });
});
