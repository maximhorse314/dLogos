import fs from "node:fs";
import path from "node:path";
import { HEX_CORE_STOPS, HEX_INITIALS_INK, PALETTE_TOKEN_SOURCE, paletteFor, GOLD_FILL } from "../../shared/palette";

/**
 * The palette is a MIRROR of components/explore-delphi/explore.module.css and
 * a mirror drifts silently. Parse the stylesheet's `.root` (light) and
 * `:global(.dark) .root` (dark) blocks and assert every mirrored token matches.
 */
const css = fs.readFileSync(path.join(process.cwd(), "components/explore-delphi/explore.module.css"), "utf8");

function block(selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`selector not found: ${selector}`);
  const open = css.indexOf("{", start);
  const close = css.indexOf("}", open);
  return css.slice(open + 1, close);
}

function tokens(blockText: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of Array.from(blockText.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g))) out[m[1]] = m[2].trim();
  return out;
}

const light = tokens(block("\n.root {"));
const dark = tokens(block(":global(.dark) .root {"));

describe("delphi palette mirror", () => {
  it("light matches the stylesheet token for token", () => {
    const p = paletteFor("light");
    for (const [field, token] of Object.entries(PALETTE_TOKEN_SOURCE)) {
      expect({ field, value: p[field as keyof typeof p] }).toEqual({ field, value: light[token] });
    }
    // gold-fill is defined once (light) and inherited by dark.
    expect(GOLD_FILL).toBe(light["--gold-fill"]);
  });

  it("dark matches the stylesheet token for token", () => {
    const p = paletteFor("dark");
    for (const [field, token] of Object.entries(PALETTE_TOKEN_SOURCE)) {
      const expected = dark[token] ?? light[token]; // dark redefines a subset; the rest inherit
      expect({ field, value: p[field as keyof typeof p] }).toEqual({ field, value: expected });
    }
  });

  it("muted text clears AA on its paper in both themes (measured, see palette.ts)", () => {
    // WCAG relative luminance, sRGB.
    const lum = (hex: string) => {
      const c = hex.replace("#", "");
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.substr(i, 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => {
      const [l1, l2] = [lum(a), lum(b)];
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    for (const theme of ["light", "dark"] as const) {
      const p = paletteFor(theme);
      expect(ratio(p.ink, p.paper)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.mutedText, p.paper)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.accentStrong, p.paper)).toBeGreaterThanOrEqual(4.5);
      // Gold as text on paper is used only at display sizes: AA-large is 3:1.
      expect(ratio(p.goldInk, p.paper)).toBeGreaterThanOrEqual(3);
      // The CTA label is >= 26px semibold: AA-large.
      expect(ratio(p.onAccent, p.ctaFill)).toBeGreaterThanOrEqual(3);
      expect(ratio(p.onGold, GOLD_FILL)).toBeGreaterThanOrEqual(4.5);
      // A person's NAME is gold in both themes (Ankit, wave 3) and renders at
      // headline sizes only: AA-large (3:1). Light #947845 on paper is 3.88:1,
      // dark #e3bd6a is 10.9:1 — both measured again in the wave-3 probe.
      expect(ratio(p.nameInk, p.paper)).toBeGreaterThanOrEqual(3);
      // Fan-hex initials: the molecule's near-white on the core gradient's
      // lighter stop (the worst case).
      expect(ratio(HEX_INITIALS_INK, HEX_CORE_STOPS[0])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("names are gold ink in BOTH themes (wave 3), and never edit --gold-ink", () => {
    const l = paletteFor("light");
    const d = paletteFor("dark");
    expect(l.nameInk).toBe(l.goldInk);
    expect(d.nameInk).toBe(d.goldInk);
    expect(l.goldInk).toBe(light["--gold-ink"]);
    expect(d.goldInk).toBe(dark["--gold-ink"]);
  });
});
