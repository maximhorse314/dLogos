import path from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { initNodeRenderer, shareFont } from "@/services/shareCards/draw/render";

/**
 * The server must draw each weight in the face the browser registers for it
 * (`ensureShareFonts`: Regular 400, Medium 500, Semibold 600, Bold 700). Skia
 * matches by the weight written inside each file (Regular says 375, Semibold
 * 596), so one family holding all four drew 400 as Medium and 600 as Bold.
 *
 * The 2026-10 cards also set weights off the hundreds (460, 540) in the
 * "AuthorVar" family the browser loads from Author's variable font. The server
 * registers that file too and turns the weight into a `wght` axis value, or those
 * headlines would draw in the variable font's default instance (700) or not match.
 */
it("maps the browser families to the registered ones, one static face per weight", () => {
  expect(shareFont("600 40px \"Author\", Georgia, serif")).toEqual({ font: "400 40px \"AuthorShare600\", Georgia, serif", variation: "normal" });
  expect(shareFont("800 40px \"Author\", serif").font).toBe("400 40px \"AuthorShare700\", serif");
  expect(shareFont("400 79px \"Archivo Black\"")).toEqual({ font: "400 79px \"Archivo Black\"", variation: "normal" });
});

it("moves an off-hundred weight of the variable face into the wght axis", () => {
  expect(shareFont("460 52px \"AuthorVar\", \"Author\", Georgia, serif")).toEqual({
    font: "500 52px \"AuthorShareVar\", \"AuthorShare500\", Georgia, serif",
    variation: "\"wght\" 460",
  });
});

it.each([
  [400, "Author-Regular"],
  [500, "Author-Medium"],
  [600, "Author-Semibold"],
  [700, "Author-Bold"],
])("draws Author %i in %s, pixel for pixel", (weight, face) => {
  initNodeRenderer();
  const probe = `Probe-${face}`;
  GlobalFonts.registerFromPath(path.join(process.cwd(), "public/fonts/Author", `${face}.woff2`), probe);
  const ink = (font: string) => {
    const canvas = createCanvas(700, 70);
    const ctx = canvas.getContext("2d");
    ctx.font = font;
    ctx.fillText("The Joe Rogan Experience", 4, 52);
    return Buffer.from(ctx.getImageData(0, 0, 700, 70).data);
  };
  expect(ink(`${weight} 44px "Author", Georgia, serif`).equals(ink(`400 44px "${probe}"`))).toBe(true);
});

it("draws 460 between 400 and 540, not as the 700 default instance", () => {
  initNodeRenderer();
  const ctx = createCanvas(10, 10).getContext("2d") as unknown as CanvasRenderingContext2D;
  const width = (weight: number) => {
    ctx.font = `${weight} 52px "AuthorVar", "Author", Georgia, serif`;
    return ctx.measureText("The fans are speaking").width;
  };
  const [w400, w460, w540, w700] = [400, 460, 540, 700].map(width);
  expect(w400).toBeLessThan(w460);
  expect(w460).toBeLessThan(w540);
  expect(w540).toBeLessThan(w700);
  // A face that did not match measures many times wider (tofu).
  expect(w700 / w400).toBeLessThan(1.2);
});
