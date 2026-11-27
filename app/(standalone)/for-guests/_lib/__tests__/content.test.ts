import { ASKS, FACTS, FAQ, PAGE_POINTS, PITCHES, PITCH_PROOF } from "../content";

/**
 * The page's copy follows docs/german-copy.md (decision d7): no em or en
 * dashes in prose, no exclamation marks. Pinned here so a copy edit cannot
 * slip one back in.
 */

function allCopy(): string[] {
  return [
    ...FACTS.flatMap((f) => [f.figure, f.label, f.source.name]),
    ...ASKS.map((a) => a.text),
    ...PAGE_POINTS.flatMap((p) => [p.title, p.body]),
    ...PITCHES.flatMap((p) => [p.label, p.subject, p.body, p.sign]),
    PITCH_PROOF.topAsk,
    ...FAQ.flatMap((f) => [f.q, f.a]),
  ];
}

describe("/for-guests copy", () => {
  it("has no em or en dashes", () => {
    for (const text of allCopy()) expect(text).not.toMatch(/[–—]/);
  });

  it("has no exclamation marks", () => {
    for (const text of allCopy()) expect(text).not.toContain("!");
  });

  it("asks every FAQ as a question", () => {
    for (const item of FAQ) expect(item.q.trim().endsWith("?")).toBe(true);
  });

  it("links every fact to its source over https", () => {
    for (const fact of FACTS) expect(fact.source.url).toMatch(/^https:\/\//);
  });

  it("states the same count in the nominated pitch as in its proof card", () => {
    const nominated = PITCHES.find((p) => p.key === "nominated");
    const count = PITCH_PROOF.votes.toLocaleString("en-US");
    expect(nominated?.subject).toContain(count);
    expect(nominated?.body).toContain(count);
  });

  it("offers exactly the two pitches the toggle switches between", () => {
    expect(PITCHES.map((p) => p.key)).toEqual(["cold", "nominated"]);
  });
});
