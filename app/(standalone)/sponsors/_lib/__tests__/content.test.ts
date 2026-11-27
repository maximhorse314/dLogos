import { SPONSOR_BUDGETS, SPONSOR_TOPICS } from "../brief";
import { CATEGORIES } from "@/constants/categories";
import { HOST_READ_CPM } from "../estimate";
import {
  AD_ROWS,
  BRIEF,
  FAQ,
  METRICS,
  NEXT_STEPS,
  PLACEMENTS,
  PROOF,
  PROOF_SOURCE,
  REACH,
  REPORT_EXAMPLE,
  SPONSOR_ROWS,
  STEPS,
  TIER_COPY,
  TIERS_LEDE,
  TIERS_NOTE,
} from "../content";

/**
 * The page's copy follows docs/german-copy.md (decision d7): no em or en
 * dashes in prose, no exclamation marks, no hype words. Pinned here so a copy
 * edit cannot slip one back in.
 */

function allCopy(): string[] {
  return [
    ...AD_ROWS.flatMap((r) => [r.k, r.v]),
    ...SPONSOR_ROWS.flatMap((r) => [r.k, r.v]),
    ...REACH.flatMap((r) => [r.who, r.body]),
    ...PROOF.flatMap((p) => [p.figure, p.label]),
    PROOF_SOURCE,
    ...STEPS.flatMap((s) => [s.who, s.title, s.body]),
    ...PLACEMENTS.flatMap((p) => [p.title, p.body, p.caption]),
    ...Object.values(TIER_COPY).flatMap((t) => [t.name, t.cta, ...t.items]),
    TIERS_LEDE,
    TIERS_NOTE,
    ...METRICS.flatMap((m) => [m.name, m.body]),
    REPORT_EXAMPLE,
    ...NEXT_STEPS.flatMap((n) => [n.title, n.body]),
    ...FAQ.flatMap((f) => [f.q, f.a]),
    BRIEF.title,
    BRIEF.lede,
    BRIEF.sent,
    ...SPONSOR_BUDGETS.map((b) => b.label),
  ];
}

const HYPE = /\b(seamless|amazing|powerful|revolutionary|game-?changing|cutting-edge|unparalleled|simply|easily|just)\b/i;

describe("/sponsors copy", () => {
  it("has no em or en dashes", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/[–—]/);
  });

  it("has no exclamation marks", () => {
    for (const text of allCopy()) expect(text).not.toContain("!");
  });

  it("has no hype words or filler adverbs", () => {
    for (const text of allCopy()) expect(text).not.toMatch(HYPE);
  });

  it("asks every FAQ as a question", () => {
    for (const item of FAQ) expect(item.q.trim().endsWith("?")).toBe(true);
  });

  it("names its sources beside the campaign figures", () => {
    expect(PROOF_SOURCE).toMatch(/Lily Tang Williams/);
    expect(PROOF_SOURCE).toMatch(/Richard Heart/);
    expect(PROOF_SOURCE).toMatch(/not unique people/);
  });

  it("shows four placements and four steps", () => {
    expect(PLACEMENTS).toHaveLength(4);
    expect(STEPS.map((s) => s.n)).toEqual(["01", "02", "03", "04"]);
  });

  it("quotes the host-read CPM from its sourced constant", () => {
    expect(REPORT_EXAMPLE).toContain(`$${HOST_READ_CPM.low} to $${HOST_READ_CPM.high} CPM`);
  });

  it("reports the six metrics a media buyer asks for", () => {
    expect(METRICS.map((m) => m.name)).toEqual([
      "Impressions",
      "Effective CPM",
      "Share-card views",
      "Clicks",
      "Days live",
      "Audience fit",
    ]);
  });

  it("offers every registry domain as a topic, once, business first", () => {
    const domains = Array.from(new Set(CATEGORIES.map((c) => c.domain)));
    expect([...SPONSOR_TOPICS].sort()).toEqual([...domains].sort());
    expect(new Set(SPONSOR_TOPICS).size).toBe(SPONSOR_TOPICS.length);
    expect(SPONSOR_TOPICS.slice(0, 3)).toEqual(["Business", "Finance", "Health & Longevity"]);
  });
});
