/**
 * Review round 3, cross-cutting 2 — gold-ink #947845 is 3.88:1 on light paper,
 * AA for LARGE text only. So gold TEXT is floored at GOLD_TEXT_MIN_SIZE:
 *
 *  1. `drawRichText` demotes the `person` tone to ink whenever the FITTED
 *     size lands below the floor (names keep gold at headline sizes; a line
 *     that had to shrink is body text) — pinned against a recording context;
 *  2. no draw site passes `p.goldInk` to `drawLine` as a TEXT color below the
 *     floor — pinned by a source scan of every family draw file. Mark
 *     initials inside a clipped mark are artwork, not text tokens, and live
 *     in draw-shared's mark helpers (exempt by the palette's own comment).
 */

import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { GOLD_TEXT_MIN_SIZE, paletteFor } from "../../shared/palette";
import { drawRichText, toneColor } from "../../shared/draw-shared";
import type { CopySegment } from "../../shared/copy";

/** A recording 2D context: measureText reads the size off ctx.font at 0.5em
 * per char; every fillText records the fillStyle it painted with. */
function recordingCtx() {
  const fills: { text: string; fillStyle: string }[] = [];
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    textAlign: "",
    letterSpacing: "0px",
    save() {},
    restore() {},
    measureText(text: string) {
      const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? "16");
      return { width: text.length * size * 0.5 };
    },
    fillText(text: string) {
      fills.push({ text, fillStyle: ctx.fillStyle });
    },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fills };
}

const segments: CopySegment[] = [
  { text: "Get ", tone: "ink" },
  { text: "Michael Saylor", tone: "person" },
  { text: " on ", tone: "ink" },
  { text: "The Joe Rogan Experience", tone: "show" },
];

function paint(size: number) {
  const { ctx, fills } = recordingCtx();
  const p = paletteFor("light");
  drawRichText(ctx, p, segments, { x: 0, y: 100, maxWidth: 10000, maxLines: 1, maxSize: size, minSize: size, weight: 500 });
  // wrapSegments tokenizes by word, so match on a word each tone owns.
  const of = (word: string) => fills.find((f) => f.text.includes(word))?.fillStyle;
  return { p, person: of("Saylor"), show: of("Rogan"), ink: of("Get") };
}

describe("the gold text floor", () => {
  it("is 24px (AA-large)", () => {
    expect(GOLD_TEXT_MIN_SIZE).toBe(24);
  });

  it("drawRichText paints the person tone GOLD at the floor and above", () => {
    const { p, person, show } = paint(GOLD_TEXT_MIN_SIZE);
    expect(person).toBe(p.goldInk);
    expect(show).toBe(p.accentStrong);
  });

  it("drawRichText demotes the person tone to INK below the floor; show stays violet", () => {
    const { p, person, show, ink } = paint(GOLD_TEXT_MIN_SIZE - 2);
    expect(person).toBe(p.ink);
    expect(person).toBe(ink);
    expect(person).not.toBe(toneColor(p, "person"));
    expect(show).toBe(p.accentStrong);
  });

  it("no family draw file passes p.goldInk to a text draw below the floor", () => {
    const files = templateFileNames().filter((f) => f.startsWith("draw-") && f !== "draw-shared.ts");
    const offenders: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(templateFile(file), "utf-8");
      // Every drawLine font literal in the tree is written `{ size: N, weight: N, color: ... }`;
      // gold text is spelled either `p.goldInk` or `toneColor(p, "person")`.
      const re = /\{\s*size:\s*(\d+),[^}]*color:\s*(?:p\.goldInk|p\.nameInk|toneColor\(p,\s*"person"\))/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        if (Number(m[1]) < GOLD_TEXT_MIN_SIZE) offenders.push(`${file}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the journey guest axis label (17px) is ink, not gold", () => {
    const src = fs.readFileSync(templateFile("draw-nomination-journey.ts"), "utf-8");
    const axis = /truncateByWord\(d\.guest\.name[\s\S]{0,200}?color:\s*p\.(\w+)/.exec(src);
    expect(axis).not.toBeNull();
    expect(axis![1]).toBe("ink");
  });
});
