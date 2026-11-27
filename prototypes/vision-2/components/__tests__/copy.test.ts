/**
 * The register rules in docs/german-copy.md, plus the 2026-09-02 review's
 * language rulings, enforced rather than trusted. A copy edit that
 * reintroduces an em dash, a hype adjective, "node" in the story, or
 * "centralize" anywhere fails the build instead of shipping to an investor.
 */
import {
  BACKDROP,
  CHAOS,
  CLOSING_SUBTEXT_ALLOWS_NODES,
  DEMAND,
  FIELD_STEPS,
  FUNDS,
  HERO,
  LADDER,
  MARKET,
  NAV,
  RIPPLE,
  TRACTION,
  VENN,
  WEDGE,
  allCopyStrings,
} from "../copy";

const ALL = allCopyStrings();
const HEADS = [
  HERO.title,
  BACKDROP.title,
  DEMAND.title,
  VENN.title,
  LADDER.title,
  TRACTION.title,
  MARKET.title,
  WEDGE.title,
  FUNDS.title,
  CHAOS.title,
  RIPPLE.title,
  ...FIELD_STEPS.map((f) => f.title),
];

describe("vision copy follows the house register", () => {
  it("uses no em or en dashes as separators", () => {
    expect(ALL.filter((t) => /[—–]/.test(t))).toEqual([]);
  });

  it("uses no exclamation marks", () => {
    expect(ALL.filter((t) => t.includes("!"))).toEqual([]);
  });

  it("uses no hype adjectives or filler adverbs", () => {
    const banned =
      /\b(seamless|amazing|world-class|revolutionary|powerful|incredible|exciting|simply|effortlessly|next-gen|unleash|elevate)\b/i;
    expect(ALL.filter((t) => banned.test(t))).toEqual([]);
  });

  it("keeps one term per money concept", () => {
    const banned = /\b(escrow|escrowed|we donate|donation|donate)\b/i;
    expect(ALL.filter((t) => banned.test(t))).toEqual([]);
    const ours = [HERO, LADDER, FIELD_STEPS, RIPPLE].flatMap((v) => JSON.stringify(v));
    expect(ours.filter((t) => /\braised\b/i.test(t))).toEqual([]);
  });

  it("uses no rhetorical questions as headers", () => {
    expect(HEADS.filter((h) => h.trim().endsWith("?"))).toEqual([]);
  });

  it("tells the story in episodes and dialogue, never in nodes", () => {
    // Brian, 2026-09-02: the hero says episodes; the body prefers dialogue.
    expect(HERO.title).toMatch(/episodes/);
    // "node" is anatomy, not story. The one sanctioned use is Ankit's own
    // closing subtext, quoted verbatim.
    const offenders = ALL.filter((t) => /\bnodes?\b/i.test(t) && !CLOSING_SUBTEXT_ALLOWS_NODES.includes(t));
    expect(offenders).toEqual([]);
  });

  it("never says centralize", () => {
    // Brian, 2026-09-02: we aggregate, sensemake and coordinate; the
    // positioning cannot survive the word.
    expect(ALL.filter((t) => /centrali[sz]/i.test(t))).toEqual([]);
  });

  it("states a source beside every group of figures", () => {
    expect(TRACTION.source.length).toBeGreaterThan(10);
    expect(TRACTION.totals.label).toMatch(/\d{1,2} \w+ 20\d\d/);
    expect(MARKET.source.length).toBeGreaterThan(10);
    expect(DEMAND.source.length).toBeGreaterThan(5);
    expect(WEDGE.source.length).toBeGreaterThan(10);
    expect(FUNDS.source.length).toBeGreaterThan(5);
  });

  it("keeps the growth series monotonic and anchored to the deck's endpoints", () => {
    const values = MARKET.series.map((p) => p.value);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1]);
    expect(values[0]).toBe(30);
    expect(values[values.length - 1]).toBe(130);
    expect(MARKET.series[0].year).toBe(2024);
    expect(MARKET.series[MARKET.series.length - 1].year).toBe(2030);
  });

  it("allocates the whole raise and nothing more", () => {
    expect(FUNDS.allocation.reduce((a, r) => a + r.pct, 0)).toBe(100);
  });

  it("labels what is not live yet", () => {
    const sponsor = LADDER.rungs.find((r) => r.name === "Sponsor");
    expect(sponsor?.tag).toBe("In progress");
    const pledge = LADDER.rungs.find((r) => r.name === "Pledge");
    expect(pledge?.tag).not.toBe("Live");
    expect(FIELD_STEPS.find((f) => f.key === "sponsor")?.body).toMatch(/in progress/i);
  });

  it("uses one label per intent", () => {
    const labels = ALL.filter((t) => /get in touch|contact us|let's talk|reach out|talk to/i.test(t));
    expect(new Set(labels.map((l) => l.toLowerCase()))).toEqual(new Set([NAV.contact.toLowerCase()]));
  });

  it("keeps every heading to two lines and every lede to one breath", () => {
    // Ankit, 2026-09-04: sharper, less wordy, at most two lines per heading.
    // A field step title sits at 50px in a 540px card (about 22 characters a
    // line); a section heading sits in a 20ch box. Budgets measured, not guessed.
    const stepTitles = FIELD_STEPS.map((f) => f.title);
    expect(stepTitles.filter((h) => h.length > 44)).toEqual([]);
    const sectionTitles = HEADS.filter((h) => !stepTitles.includes(h) && h !== HERO.title);
    expect(sectionTitles.filter((h) => h.length > 46)).toEqual([]);
    const ledes = [
      ...FIELD_STEPS.map((f) => f.body),
      DEMAND.sub, VENN.sub, LADDER.sub, MARKET.sub, WEDGE.sub, FUNDS.sub, CHAOS.sub, RIPPLE.sub,
      ...BACKDROP.body,
    ];
    expect(ledes.filter((l) => l.length > 165)).toEqual([]);
  });

  it("keeps the hero within the viewport budget", () => {
    expect(HERO.title.split(/\s+/).length).toBeLessThanOrEqual(9);
    expect(HERO.lede.split(/\s+/).length).toBeLessThanOrEqual(22);
  });

  it("keeps the pledge mechanism as terms a host can check", () => {
    const pledge = [FIELD_STEPS.find((f) => f.key === "beneficiary")?.body ?? "", LADDER.rungs[2].body].join(" ");
    expect(pledge).toMatch(/charged only if the episode happens/);
    expect(pledge).toMatch(/released to/);
  });

  it("embeds real posts only, by id", () => {
    for (const t of DEMAND.tweets) expect(t.id).toMatch(/^\d{15,22}$/);
  });
});
