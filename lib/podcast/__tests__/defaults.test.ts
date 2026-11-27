import {
  DEFAULT_V3_SECTIONS,
  DEFAULT_V3_HERO,
  DEFAULT_V3_HERO_SECTIONS,
  DEFAULT_V2_SECTIONS,
  DEFAULT_PLEDGE_ENABLED,
  defaultV3SectionsForWrite,
} from "../defaults";

describe("podcast defaults", () => {
  it("DEFAULT_V3_SECTIONS — Kairon + Spin lead, then the board, Swipe, latest_episodes and share visible", () => {
    expect(DEFAULT_V3_SECTIONS).toEqual([
      { id: "activity_chiron",      visible: true,  order: -2 },
      { id: "spin",                 visible: true,  order: -1 },
      { id: "guest_suggestions",    visible: true,  order: 1 },
      { id: "swipe",                visible: true,  order: 2 },
      { id: "topics_questions",     visible: false, order: 3 },
      { id: "community_highlights", visible: false, order: 4 },
      { id: "spotlight",            visible: false, order: 5 },
      { id: "latest_episodes",      visible: true,  order: 6 },
      { id: "top_fans",             visible: false, order: 7 },
      { id: "dive_deeper",          visible: false, order: 8 },
      { id: "share",                visible: true,  order: 9 },
    ]);
  });

  it("defaultV3SectionsForWrite numbers the defaults from 1, in default order (the PATCH route needs order >= 1)", () => {
    const rows = defaultV3SectionsForWrite();
    expect(rows.map((s) => s.id)).toEqual(DEFAULT_V3_SECTIONS.map((s) => s.id));
    expect(rows.map((s) => s.order)).toEqual(rows.map((_, i) => i + 1));
  });

  it("share is last, so the section closes the page above \"You Might Also Like\"", () => {
    const orders = DEFAULT_V3_SECTIONS.map((s) => s.order);
    const share = DEFAULT_V3_SECTIONS.find((s) => s.id === "share");
    expect(share?.order).toBe(Math.max(...orders));
  });

  it("DEFAULT_V3_HERO — only nominations + votes stats on; preview cards off", () => {
    expect(DEFAULT_V3_HERO).toEqual({
      show_stats: true,
      show_stat_nominations: true,
      show_stat_votes: true,
      show_stat_questions: false,
      show_stat_fans: false,
      show_top_nominees: false,
      show_activity_feed: true,
      show_topics_questions: false,
      show_top_fans: false,
    });
  });

  it("DEFAULT_V3_HERO_SECTIONS — activity feed first, stats second", () => {
    expect(DEFAULT_V3_HERO_SECTIONS).toEqual([
      { id: "activity_feed", visible: true, order: 1 },
      { id: "stats",         visible: true, order: 2 },
    ]);
  });

  it("DEFAULT_V2_SECTIONS — V2 layout unchanged from previous behavior", () => {
    expect(DEFAULT_V2_SECTIONS).toEqual([
      { id: "latest_episodes",      visible: true, order: 1 },
      { id: "community_highlights", visible: true, order: 2 },
      { id: "topics_questions",     visible: true, order: 3 },
      { id: "guest_suggestions",    visible: true, order: 4 },
      { id: "dive_deeper",          visible: true, order: 5 },
    ]);
  });

  it("DEFAULT_PLEDGE_ENABLED — pledge flow off by default", () => {
    expect(DEFAULT_PLEDGE_ENABLED).toBe(false);
  });
});
