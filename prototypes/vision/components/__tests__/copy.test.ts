/**
 * The register rules in docs/german-copy.md, enforced rather than trusted. A
 * copy edit that reintroduces an em dash, a hype adjective or an unsourced
 * figure fails the build instead of shipping to an investor.
 */
import { CLOSING, FIELD_STEPS, HERO, LADDER, MARKET, NAV, TRACTION, WEDGE, allCopyStrings } from "../copy";

const ALL = allCopyStrings();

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
    // Pledged is never raised (except about someone else's fundraiser, which
    // the market section reports as a fact about them), committed is never
    // escrowed, released to is never we donate.
    const banned = /\b(escrow|escrowed|we donate|donation|donate)\b/i;
    expect(ALL.filter((t) => banned.test(t))).toEqual([]);
    const ours = [HERO, LADDER, FIELD_STEPS, CLOSING].flatMap((v) => JSON.stringify(v));
    expect(ours.filter((t) => /\braised\b/i.test(t))).toEqual([]);
  });

  it("uses no rhetorical questions as headers", () => {
    const heads = [HERO.title, LADDER.title, TRACTION.title, MARKET.title, WEDGE.title, CLOSING.title, ...FIELD_STEPS.map((f) => f.title)];
    expect(heads.filter((h) => h.trim().endsWith("?"))).toEqual([]);
  });

  it("states a source beside every group of figures", () => {
    expect(TRACTION.source.length).toBeGreaterThan(10);
    expect(TRACTION.totals.label).toMatch(/\d{1,2} \w+ 20\d\d/);
    expect(MARKET.source.length).toBeGreaterThan(10);
    expect(MARKET.proofSource.length).toBeGreaterThan(5);
    expect(WEDGE.source.length).toBeGreaterThan(10);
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

  it("keeps the hero within the viewport budget", () => {
    expect(HERO.title.split(/\s+/).length).toBeLessThanOrEqual(9);
    expect(HERO.lede.split(/\s+/).length).toBeLessThanOrEqual(22);
  });

  it("keeps the pledge mechanism as terms a host can check", () => {
    const pledge = [FIELD_STEPS.find((f) => f.key === "beneficiary")?.body ?? "", LADDER.rungs[2].body].join(" ");
    expect(pledge).toMatch(/charged only if the episode happens/);
    expect(pledge).toMatch(/released to/);
  });
});
