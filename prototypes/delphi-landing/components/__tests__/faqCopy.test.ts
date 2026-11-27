/**
 * The FAQ is the longest stretch of prose on the page, so the register rules
 * in docs/german-copy.md are enforced here rather than trusted. A copy edit
 * that reintroduces an em dash, a hype adjective, or pledging vocabulary
 * fails the build instead of shipping.
 */
import { FAQ_ITEMS } from "../faqData";

const ALL_TEXT = FAQ_ITEMS.flatMap((i) => [i.question, ...i.answer]);
const JOINED = ALL_TEXT.join(" ");

describe("FAQ copy follows the house register", () => {
  it("uses no em dashes", () => {
    // d7, Ankit's explicit 2026-07-31 ruling. A period, comma, colon or
    // parenthesis does the job.
    const offenders = ALL_TEXT.filter((t) => t.includes("—"));
    expect(offenders).toEqual([]);
  });

  it("does not discuss pledging", () => {
    // Deliberately out of scope for this page. The words are checked rather
    // than the concept, which is the part a copy edit can reintroduce.
    const banned = /\b(pledge|pledged|pledging|pledges|backer|backers|escrow|donate|donation)\b/i;
    expect(ALL_TEXT.filter((t) => banned.test(t))).toEqual([]);
  });

  it("uses no hype adjectives or filler adverbs", () => {
    const banned =
      /\b(seamless|amazing|world-class|revolutionary|powerful|incredible|exciting|simply|effortlessly)\b/i;
    expect(ALL_TEXT.filter((t) => banned.test(t))).toEqual([]);
  });

  it("uses no exclamation marks", () => {
    expect(JOINED).not.toContain("!");
  });

  it("avoids vague plurals where a number belongs", () => {
    // "thousands of fans" when the number is known; "tons of" ever.
    const banned = /\b(tons of|lots of|thousands of (fans|people|listeners)|a ton of)\b/i;
    expect(ALL_TEXT.filter((t) => banned.test(t))).toEqual([]);
  });

  it("states every cited figure with its source in the same sentence", () => {
    // A number without an attributable source is the thing the register calls
    // a soft lie. Both figures on this page are from posts on the blog.
    const withDigits = ALL_TEXT.filter((t) => /\d/.test(t) && /%|million/.test(t));
    expect(withDigits.length).toBeGreaterThan(0);
    for (const line of withDigits) {
      expect(line).toMatch(/Buzzsprout|Edison Research/);
    }
  });
});

describe("FAQ structure", () => {
  it("has a stable, unique id per item, since ids drive the ARIA wiring", () => {
    const ids = FAQ_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[a-z0-9-]+$/.test(id))).toBe(true);
  });

  it("gives every question at least one answer paragraph", () => {
    expect(FAQ_ITEMS.every((i) => i.answer.length > 0)).toBe(true);
    expect(FAQ_ITEMS.every((i) => i.answer.every((p) => p.trim().length > 0))).toBe(true);
  });

  it("phrases every question as a question", () => {
    expect(FAQ_ITEMS.every((i) => i.question.trim().endsWith("?"))).toBe(true);
  });

  it("is long enough to be worth an accordion and short enough to read", () => {
    expect(FAQ_ITEMS.length).toBeGreaterThanOrEqual(6);
    expect(FAQ_ITEMS.length).toBeLessThanOrEqual(12);
  });

  it("keeps answers to a glance", () => {
    // Sentences, not essays: the longest single paragraph stays under ~55
    // words so an open item never pushes the next question off screen.
    for (const item of FAQ_ITEMS) {
      for (const para of item.answer) {
        expect(para.trim().split(/\s+/).length).toBeLessThanOrEqual(55);
      }
    }
  });
});
