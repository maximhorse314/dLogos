import { PLEDGE_EXPIRY_WINDOW_DAYS, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import {
  ASKS,
  CAMPAIGN_ASKS,
  CAMPAIGN_VOICES,
  COPY,
  FACTS,
  FAQ,
  LIFECYCLE,
  PILLARS,
  STEPS,
  VOICE_WAYS,
  feeOn,
} from "../content";

/**
 * Every string /for-beneficiaries renders lives in `content.ts`, so this file
 * can hold all of it to docs/german-copy.md (decision d7) and to pledging's
 * own rules (`lib/pledging/__tests__/copyRegister.test.ts`): no dashes or
 * exclamation marks, fees in dollars and never a rate, "pledged" never
 * "raised", the charge waits for the episode to be PUBLISHED, and
 * deductibility only ever denied.
 */

/** Every string under a value; functions are called with placeholder arguments. */
function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "function") {
    const args = Array.from({ length: value.length }, (_, i) => String(i + 7));
    return strings((value as (...a: string[]) => unknown)(...args));
  }
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === "object") return Object.values(value).flatMap(strings);
  return [];
}

function allCopy(): string[] {
  return [
    ...strings(FACTS),
    ...strings(ASKS.map((a) => a.text)),
    ...strings(PILLARS),
    ...strings(STEPS),
    ...strings(CAMPAIGN_ASKS),
    ...strings(CAMPAIGN_VOICES),
    ...strings(VOICE_WAYS),
    ...strings(LIFECYCLE),
    ...strings(FAQ),
    ...strings(COPY),
  ];
}

describe("/for-beneficiaries copy", () => {
  it("has no em or en dashes", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/[–—]/);
  });

  it("has no exclamation marks", () => {
    for (const text of allCopy()) expect(text).not.toContain("!");
  });

  it("states no fee as a rate (O1): every fee is a dollar figure", () => {
    for (const text of allCopy()) expect(text).not.toContain("%");
  });

  it("says pledged, never raised", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/\braised?\b/i);
  });

  it("only ever denies deductibility", () => {
    // A question ("Are pledges tax-deductible?") claims nothing; every statement that raises it must deny it.
    const statements = allCopy().filter((text) => !text.trim().endsWith("?"));
    const raising = statements.flatMap((text) => text.match(/[^.]*deduct(?:ib|ion|able)[^.]*\.?/gi) ?? []);
    expect(raising.length).toBeGreaterThan(0);
    for (const sentence of raising) expect(sentence).toMatch(/\bnot\b/i);
  });

  it("names the charge trigger as published, never happens, confirmed or airs", () => {
    for (const text of allCopy()) {
      expect(text).not.toMatch(/\bhappens\b/i);
      expect(text).not.toMatch(/\bconfirmed\b/i);
      expect(text).not.toMatch(/\bair(s|ed)?\b/i);
    }
    expect(allCopy().some((text) => /\bpublished\b/.test(text))).toBe(true);
  });

  it("states the pledge window from the one constant the pledge flow uses", () => {
    const window = String(PLEDGE_EXPIRY_WINDOW_DAYS);
    expect(LIFECYCLE.find((s) => s.title === "Published")?.body).toContain(window);
    expect(COPY.pledge.window).toContain(window);
    expect(FAQ.find((f) => f.q.startsWith("When is"))?.a).toContain(`${window} days`);
  });

  it("quotes the fee the pledge flow charges", () => {
    expect(feeOn(10)).toBe(`$${(estimatePledgeFeeCents(1000) / 100).toFixed(2)}`);
    expect(feeOn(50)).toBe(`$${(estimatePledgeFeeCents(5000) / 100).toFixed(2)}`);
    expect(FAQ.find((f) => f.q === "What does dLogos take?")?.a).toContain(feeOn(50));
  });

  it("asks every FAQ as a question", () => {
    for (const item of FAQ) expect(item.q.trim().endsWith("?")).toBe(true);
  });

  it("links every fact to its source over https", () => {
    for (const fact of FACTS) expect(fact.source.url).toMatch(/^https:\/\//);
  });

  it("tags the pledge's charge and release Planned: charging is not switched on anywhere", () => {
    const status = Object.fromEntries(LIFECYCLE.map((s) => [s.title, s.status]));
    expect(status.Charged).toBe("Planned");
    expect(status.Released).toBe("Planned");
  });

  it("tags a cause on a nomination page, and fan pledges, as the pilot they are", () => {
    expect(STEPS.find((s) => s.legend === "Your cause")?.status).toBe("Pilot");
    expect(STEPS.find((s) => s.legend === "The fans")?.status).toBe("Pilot");
    expect(PILLARS.find((p) => p.title === "Donations")?.pilot).toBe(true);
    expect(COPY.hero.note).toMatch(/pilot/i);
  });
});
