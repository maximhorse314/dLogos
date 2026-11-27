import fs from "fs";
import path from "path";

/**
 * The flow's dark theme, pinned at the stylesheet.
 *
 * Dark is done the way PR #2053 did the landing: one re-pointed token block plus a
 * delimited block of overrides at the end of the file, so THE LIGHT RENDERING IS
 * UNCHANGED BY CONSTRUCTION rather than by review. These tests keep that property
 * true as the file grows, because the failure mode is silent both ways — a light
 * declaration smuggled into the dark block changes a shipped surface nobody was
 * looking at, and a new token with no dark twin renders a cream panel on a dark
 * page while every unit test still passes.
 */
const CSS = fs.readFileSync(
  path.join(__dirname, "..", "nominate.module.css"),
  "utf8"
);

const MARKER = "DARK OVERRIDES";

/** Selector lines, paired with the 1-based line they start on. */
function selectors(source: string): { line: number; selector: string }[] {
  const out: { line: number; selector: string }[] = [];
  const lines = source.split("\n");
  let inComment = false;
  let pending: string[] = [];
  lines.forEach((raw, i) => {
    let line = raw;
    if (inComment) {
      const end = line.indexOf("*/");
      if (end === -1) return;
      inComment = false;
      line = line.slice(end + 2);
    }
    const start = line.indexOf("/*");
    if (start !== -1 && line.indexOf("*/", start) === -1) {
      inComment = true;
      line = line.slice(0, start);
    }
    const text = line.trim();
    if (!text) return;
    if (text.endsWith(",")) {
      pending.push(text.slice(0, -1).trim());
      return;
    }
    if (text.endsWith("{")) {
      const head = text.slice(0, -1).trim();
      const parts = [...pending, head].filter(Boolean);
      pending = [];
      parts.forEach((p) => out.push({ line: i + 1, selector: p }));
      return;
    }
    pending = [];
  });
  return out;
}

/** The declarations of one `name {` block, as `prop: value` strings. */
function block(source: string, header: string): string[] {
  const at = source.indexOf(header);
  if (at === -1) throw new Error(`no such block: ${header}`);
  const end = source.indexOf("}", at);
  return source
    .slice(at + header.length, end)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("/*") && !l.startsWith("*"));
}

const customProps = (decls: string[]) =>
  decls
    .filter((d) => d.startsWith("--"))
    .map((d) => d.split(":")[0].trim());

describe("nominate.module.css dark theme", () => {
  it("re-points the token block rather than editing the light one", () => {
    expect(CSS).toContain(":global(.dark) .root {");
    // The dark root has to come from a `.dark` ANCESTOR, which is what next-themes
    // stamps on <html> (attribute="class"). A `.root.dark` would never match.
    expect(CSS).not.toContain(".root:global(.dark)");
  });

  it("gives every light token a dark value, except the mark fill", () => {
    const light = customProps(block(CSS, ".root {"));
    const dark = customProps(block(CSS, ":global(.dark) .root {"));
    expect(light.length).toBeGreaterThan(10);

    // Fonts are not colours; --gold-fill is a MARK fill (the gold ring, the copied
    // chip) and is legible on both grounds, so it deliberately has no dark twin.
    const exempt = new Set(["--serif", "--sans", "--mono", "--gold-fill"]);
    const missing = light.filter((t) => !exempt.has(t) && !dark.includes(t));
    expect(missing).toEqual([]);
  });

  it("declares color-scheme so the UA paints form chrome dark too", () => {
    expect(block(CSS, ":global(.dark) .root {")).toContain("color-scheme: dark;");
  });

  it("scopes every rule after the override marker to .dark", () => {
    const at = CSS.indexOf(MARKER);
    expect(at).toBeGreaterThan(0);
    const offenders = selectors(CSS.slice(at))
      .filter((s) => !s.selector.startsWith("@"))
      .filter((s) => !s.selector.includes(":global(.dark)"));
    expect(offenders.map((o) => o.selector)).toEqual([]);
  });

  it("keeps the dark work in one place: no .dark rules before the marker", () => {
    const at = CSS.indexOf(MARKER);
    const before = CSS.slice(0, at);
    const strays = selectors(before)
      .filter((s) => s.selector.includes(":global(.dark)"))
      .map((s) => s.selector);
    // The token block is the one exception, and it sits with the light one on purpose.
    expect(strays).toEqual([":global(.dark) .root"]);
  });

  it("leaves fixed artwork and the Stripe Checkout iframe alone", () => {
    const at = CSS.indexOf(MARKER);
    const dark = CSS.slice(at);
    // The share-card nav overlays the rendered 1200x630 card, which is dark in BOTH
    // themes, so it is pinned to the light values rather than themed.
    expect(dark).toContain(":global(.dark) .cardNavBtn {");
    expect(dark).toMatch(/:global\(\.dark\) \.cardNavBtn \{[^}]*#fbf6f0/);
    // Embedded Checkout has no appearance API; the frame stays light and says why.
    expect(dark).toMatch(/:global\(\.dark\) \.boostPayFrame \{[^}]*#fff/);
  });
});
