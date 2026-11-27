/**
 * Scratch canvases for the draw code (grain tiles, duotone surfaces, layers).
 *
 * The browser gets a DOM canvas. The server renderer
 * (scripts/share-cards/lib/nodeRender.ts) injects its own, which is the only way
 * the same draw code runs outside a browser. A draw file never creates a canvas
 * itself; a test pins that.
 */
type Factory = (width: number, height: number) => HTMLCanvasElement;
let factory: Factory | null = null;

export function setScratchCanvasFactory(f: Factory | null): void {
  factory = f;
}

export function createScratchCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (factory) return factory(width, height);
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
