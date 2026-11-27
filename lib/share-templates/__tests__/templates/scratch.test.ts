import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { createScratchCanvas, setScratchCanvasFactory } from "../../shared/scratch";

/**
 * The server renderer (scripts/share-cards/lib/nodeRender.ts) runs the SAME
 * draw code as the browser. It can only do that if no draw file makes its own
 * DOM canvas: every scratch surface goes through createScratchCanvas, which the
 * server points at its own canvas.
 */
afterEach(() => setScratchCanvasFactory(null));

it("uses the injected factory (the server renderer's canvas)", () => {
  const fake = { width: 0, height: 0 } as HTMLCanvasElement;
  setScratchCanvasFactory((w, h) => Object.assign(fake, { width: w, height: h }));
  expect(createScratchCanvas(10, 20)).toBe(fake);
  expect(fake.width).toBe(10);
  expect(fake.height).toBe(20);
});

it("falls back to a sized DOM canvas in the browser", () => {
  const canvas = createScratchCanvas(12, 7);
  expect(canvas?.tagName).toBe("CANVAS");
  expect(canvas?.width).toBe(12);
  expect(canvas?.height).toBe(7);
});

it("no draw file creates its own canvas", () => {
  const files = templateFileNames().filter((n) => /^(draw-|duotone).*\.ts$/.test(n));
  expect(files.length).toBeGreaterThan(3);
  for (const f of files) {
    expect(fs.readFileSync(templateFile(f), "utf-8")).not.toMatch(/document\.createElement\(["']canvas["']\)/);
  }
});
