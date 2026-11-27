import {
  DEFAULT_NOMINATION_SECTIONS,
  DEFAULT_ACTIVITY_FEED_SPEED,
  defaultVisibilityFor,
} from "../defaults";

describe("nomination defaults", () => {
  it("DEFAULT_NOMINATION_SECTIONS — pinned first, then reorderable, with current visibility", () => {
    expect(DEFAULT_NOMINATION_SECTIONS).toEqual([
      { id: "topics_carousel",      visible: false, order: 1  },
      { id: "stats",                visible: false, order: 2  },
      { id: "activity_chiron",      visible: true,  order: 3  },
      { id: "hero_speaker_overlay", visible: false, order: 4  },
      { id: "context",              visible: true,  order: 5  },
      { id: "pledges",              visible: true,  order: 6  },
      { id: "voices",               visible: true,  order: 7  },
      { id: "sponsor",              visible: false, order: 8  },
      { id: "catalysts",            visible: true,  order: 9  },
      { id: "updates",              visible: true,  order: 10 },
      { id: "shape",                visible: true,  order: 11 },
      { id: "saying",               visible: true,  order: 12 },
      { id: "supporters",           visible: true,  order: 13 },
      { id: "featured_videos",      visible: true,  order: 14 },
      { id: "deep_dive",            visible: false, order: 15 },
      { id: "related",              visible: true,  order: 16 },
      { id: "share",                visible: false, order: 17 },
    ]);
  });

  it("DEFAULT_ACTIVITY_FEED_SPEED — 30 px/s", () => {
    expect(DEFAULT_ACTIVITY_FEED_SPEED).toBe(30);
  });

  it("shows the featured_videos section by default, directly after supporters", () => {
    const supporters = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "supporters");
    const featured = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "featured_videos");
    expect(featured!.visible).toBe(true);
    expect(featured!.order).toBe(supporters!.order + 1);
  });

  /**
   * Relational, like the two assertions around it, so a later insert has to think about the
   * adjacency rather than only about renumbering. The ask follows the argument: `context` is
   * the case for the conversation and `voices` is the "What People Are Saying" band, so
   * Pledges sits between them — a reader who has just been given the reason is at the point
   * of acting on it. Moving it back below the voices puts the money eight sections down.
   */
  it("places the pledges section between the case and What People Are Saying, visible by default", () => {
    const context = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "context");
    const pledges = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "pledges");
    const voices = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "voices");
    expect(pledges!.visible).toBe(true);
    expect(pledges!.order).toBe(context!.order + 1);
    expect(pledges!.order).toBe(voices!.order - 1);
  });

  it("places the sponsor section directly above catalysts, hidden by default (opt-in)", () => {
    const sponsor = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "sponsor");
    const catalysts = DEFAULT_NOMINATION_SECTIONS.find((s) => s.id === "catalysts");
    expect(sponsor!.visible).toBe(false);
    expect(sponsor!.order).toBe(catalysts!.order - 1);
  });
});

describe("defaultVisibilityFor", () => {
  it("returns the default visibility for a known section id", () => {
    expect(defaultVisibilityFor("topics_carousel")).toBe(false);
    expect(defaultVisibilityFor("stats")).toBe(false);
    expect(defaultVisibilityFor("activity_chiron")).toBe(true);
    expect(defaultVisibilityFor("shape")).toBe(true);
    expect(defaultVisibilityFor("featured_videos")).toBe(true);
    expect(defaultVisibilityFor("deep_dive")).toBe(false);
    expect(defaultVisibilityFor("sponsor")).toBe(false);
  });
});
