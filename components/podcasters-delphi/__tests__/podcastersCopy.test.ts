import {
  CAMPAIGN_STATS,
  CLAIM_COPY,
  ENGAGEMENT_FIGURE,
  FEATURE_CARDS,
  FEED_ITEMS,
  FEED_SOURCES,
  GROWTH_METRICS,
  GUEST_FIGURE,
  HERO_STATS,
  SIGNAL_FIGURE,
  STAGES,
  STEPS,
  TEAM_MEMBER,
} from "../data";

/** Every string a visitor can read on the page, from one place. */
const ALL_COPY: string[] = [
  ...HERO_STATS.flatMap((s) => [s.value, s.label]),
  ...CAMPAIGN_STATS.flatMap((s) => [s.value, s.label]),
  ...STEPS.flatMap((s) => [s.title, s.body]),
  ...FEATURE_CARDS.flatMap((c) => [c.title, c.body]),
  ...GROWTH_METRICS.flatMap((m) => [m.value, m.label]),
  ...FEED_ITEMS.map((f) => f.text),
  ...FEED_SOURCES,
  ...STAGES.flatMap((s) => [s.title, s.caption, s.subtitle, ...s.items]),
  ...Object.values(CLAIM_COPY),
];

describe("podcasters copy register (docs/german-copy.md, d7)", () => {
  it("uses no em dashes", () => {
    const offenders = ALL_COPY.filter((line) => line.includes("—"));
    expect(offenders).toEqual([]);
  });

  it("uses no exclamation marks", () => {
    const offenders = ALL_COPY.filter((line) => line.includes("!"));
    expect(offenders).toEqual([]);
  });

  it("uses no emoji or decorative tick glyphs in the stage lists", () => {
    // The previous build baked "✓  " into every stage item, which
    // made the list unstyleable and put a non-breaking space in the copy.
    // The tick is now a rendered icon, so the strings must be plain.
    const offenders = STAGES.flatMap((s) => s.items).filter((item) =>
      /[✓✔ ]/.test(item),
    );
    expect(offenders).toEqual([]);
  });
});

describe("podcasters content structure", () => {
  it("gives every feature card a distinct figure", () => {
    const figures = FEATURE_CARDS.map((c) => c.figure);
    expect(new Set(figures).size).toBe(figures.length);
  });

  it("keeps ids and step numbers unique", () => {
    expect(new Set(FEATURE_CARDS.map((c) => c.id)).size).toBe(FEATURE_CARDS.length);
    expect(new Set(STEPS.map((s) => s.number)).size).toBe(STEPS.length);
    expect(new Set(STAGES.map((s) => s.title)).size).toBe(STAGES.length);
  });

  it("keeps the hero proof row to three stats so it never wraps", () => {
    expect(HERO_STATS).toHaveLength(3);
  });

  it("carries the campaign claims verbatim", () => {
    // Ankit's ruling 2026-08-10: these are business claims, not platform
    // metrics, and they ship unchanged. Pinned so a later "let's make these
    // real" pass has to be a deliberate decision rather than a quiet edit.
    expect(CAMPAIGN_STATS.map((s) => s.value)).toEqual(["250K+", "40%+", "72hr", "$0"]);
    expect(HERO_STATS.map((s) => s.value)).toEqual(["250K+", "800+", "$0"]);
  });
});

describe("podcasters illustration assets", () => {
  const assets = [
    GUEST_FIGURE.speakerImage,
    GUEST_FIGURE.showImage,
    ENGAGEMENT_FIGURE.speakerImage,
    SIGNAL_FIGURE.speakerImage,
    SIGNAL_FIGURE.showImage,
    TEAM_MEMBER.imageUrl,
  ];

  it("serves every figure image from our own /public, never a remote host", () => {
    // A raw external URL in an <img> is the image-proxy violation these
    // figures would otherwise be (CLAUDE.md), and a marketing page has no
    // reason to reach off-origin for a fixed illustration.
    assets.forEach((src) => expect(src).toMatch(/^\/[a-z0-9_\-/.]+$/i));
  });

  it("points the booking CTA at a real scheduling link", () => {
    expect(TEAM_MEMBER.calUrl).toMatch(/^https:\/\/cal\.com\//);
  });
});
