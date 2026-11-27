import fs from "fs";
import path from "path";

/**
 * The admin page carries TWO hand-maintained tab bars — a pill row for small
 * screens (`sm:hidden`) and a large wrapping one for everything above
 * (`hidden sm:flex`) — and nothing made them agree. The Polls tab shipped with
 * a button in the mobile bar only, so on a desktop the section was imported,
 * rendered on `activeTab === "polls"`, and unreachable: a tab that exists in
 * the bundle and nowhere on the screen.
 *
 * This reads the source rather than rendering, deliberately. Which bar is
 * visible is decided by CSS, so both are in the DOM at every viewport under
 * jsdom — a render test would have to count duplicates to notice, which is
 * this same assertion with more machinery in front of it.
 */
const SOURCE = fs.readFileSync(path.join(process.cwd(), "legacy/to-port/admin/index.tsx"), "utf8");

/** exec loop rather than matchAll: this tsconfig targets below ES2015 iteration. */
function captures(source: string, pattern: RegExp): string[] {
  const out: string[] = [];
  const re = new RegExp(pattern.source, "g");
  let m = re.exec(source);
  while (m) {
    out.push(m[1]);
    m = re.exec(source);
  }
  return out;
}

const setters = captures(SOURCE, /setActiveTab\("([\w-]+)"\)/);
const rendered = captures(SOURCE, /activeTab === "([\w-]+)" &&/);

const countBy = (xs: string[]) =>
  xs.reduce<Record<string, number>>((acc, x) => ({ ...acc, [x]: (acc[x] ?? 0) + 1 }), {});
const unique = (xs: string[]) => Object.keys(countBy(xs));

describe("admin tab bars", () => {
  it("gives every tab a button in BOTH bars", () => {
    const counts = countBy(setters);
    const wrong = Object.entries(counts).filter(([, n]) => n !== 2);
    expect(wrong).toEqual([]);
  });

  it("has no section that cannot be reached", () => {
    expect(unique(rendered).filter((t) => setters.indexOf(t) === -1)).toEqual([]);
  });

  it("has no button that leads nowhere", () => {
    // A tab whose section was deleted leaves a button that silently blanks the
    // page. `metrics` is the default and renders without an === guard.
    const unrendered = unique(setters).filter((t) => rendered.indexOf(t) === -1 && t !== "metrics");
    expect(unrendered).toEqual([]);
  });

  it("still carries the polls tab", () => {
    expect(countBy(setters).polls).toBe(2);
    expect(rendered.indexOf("polls")).toBeGreaterThan(-1);
  });

  it("carries the Admin Hub tab in both bars", () => {
    expect(countBy(setters).hub).toBe(2);
    expect(rendered.indexOf("hub")).toBeGreaterThan(-1);
  });

  it("keeps pledging operable from both admin tab bars", () => {
    expect(countBy(setters).pledges).toBe(2);
    expect(rendered.indexOf("pledges")).toBeGreaterThan(-1);
  });
});
