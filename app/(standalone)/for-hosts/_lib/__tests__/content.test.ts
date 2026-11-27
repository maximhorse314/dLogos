import { FACTS, FAQ, GUEST_EXAMPLE, PILLARS, SPONSOR_EXAMPLE, STAGES, START_STEPS } from "../content";

/**
 * The page's copy follows docs/german-copy.md (decision d7): no em or en
 * dashes in prose, no exclamation marks. Pinned here so a copy edit cannot
 * slip one back in.
 */

function allCopy(): string[] {
  return [
    ...FACTS.flatMap((f) => [f.figure, f.label, f.source?.name ?? ""]),
    ...PILLARS.flatMap((p) => [p.title, p.body]),
    ...STAGES.flatMap((s) => [s.label, s.size, s.line, ...s.items]),
    ...START_STEPS.flatMap((s) => [s.title, s.body, s.cta]),
    ...FAQ.flatMap((f) => [f.q, f.a]),
    GUEST_EXAMPLE.name,
    ...SPONSOR_EXAMPLE.brands.map((b) => b.name),
    SPONSOR_EXAMPLE.openSlot,
  ];
}

describe("/for-hosts copy", () => {
  it("has no em or en dashes", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/[–—]/);
  });

  it("has no exclamation marks", () => {
    for (const text of allCopy()) expect(text).not.toContain("!");
  });

  it("asks every FAQ as a question", () => {
    for (const item of FAQ) expect(item.q.trim().endsWith("?")).toBe(true);
  });

  it("links every sourced fact over https", () => {
    for (const fact of FACTS) if (fact.source) expect(fact.source.url).toMatch(/^https:\/\//);
  });

  it("states the example's split so its parts add up to the total", () => {
    expect(GUEST_EXAMPLE.followers + GUEST_EXAMPLE.listeners).toBe(GUEST_EXAMPLE.votes);
  });

  it("gives each get-started step a known destination", () => {
    expect(START_STEPS.map((s) => s.action)).toEqual(["find", "call", "live"]);
  });
});
