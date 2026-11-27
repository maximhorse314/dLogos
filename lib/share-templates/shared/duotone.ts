/**
 * The screenprint treatment: a photograph pulled as a two-ink duotone with a
 * Floyd-Steinberg stipple over it.
 *
 * The approved v3 mockup bakes these portraits ahead of time with Pillow. In
 * production the photo arrives as a live URL and is drawn into a canvas, so the
 * pull has to happen AT RENDER TIME. This module is that pass, written to match
 * the mockup's own recipe step for step (`scratchpad/assets/prep.py::stipple`):
 *
 *   crop/cover-fit -> luminance -> autocontrast(cutoff) -> contrast
 *     -> 3-stop duotone LUT                                    (the smooth pull)
 *     -> box-downsample by `grid` -> Floyd-Steinberg to 1 bit
 *        -> nearest upscale -> colorize dark/light             (the stipple)
 *     -> blend(smooth, stipple, `blend`)
 *
 * ONLY EVER AN ENHANCEMENT. `duotoneCanvas` returns null rather than throwing
 * when the pass cannot run — no 2D context, or a canvas the browser considers
 * tainted, which makes `getImageData` throw a SecurityError. Every caller draws
 * the plain photograph in that case, so a card is never blank because a texture
 * failed. In this app the read is expected to succeed: every image reaches the
 * canvas through `loadImageCORS`, which routes any external host through Next's
 * same-origin image optimizer, and a same-origin image does not taint.
 * The existing pipeline already depends on that (a tainted canvas would break
 * `toBlob`, which is how every share image is uploaded).
 */

import { drawImageCover } from "./draw-utils";
import { createScratchCanvas } from "./scratch";
import type { CandidatePalette } from "./palette";

export type Rgb = readonly [number, number, number];

export interface DuotoneStops {
  /** The shadow ink. */
  dark: Rgb;
  /** The midtone ink, which is what gives the pull its colour. */
  mid: Rgb;
  /** The highlight, normally the paper. */
  light: Rgb;
}

export interface StippleOptions {
  /** Stipple cell size in pixels. Bigger = coarser dots. Pillow default 4. */
  grid?: number;
  /** How much of the stipple layer shows through the smooth pull, 0..1. */
  blend?: number;
  /** Contrast enhancement about the mean, Pillow's ImageEnhance.Contrast factor. */
  contrast?: number;
  /** Percent clipped from each end of the histogram before stretching. */
  autocut?: number;
  /** Cover-fit anchor, as `drawImageCover` understands it. */
  position?: "center" | "top center";
}

const DEFAULTS = { grid: 4, blend: 0.46, contrast: 1.12, autocut: 2 } as const;

/**
 * The two pulls the card set uses, per theme, in palette tokens only.
 *
 * `gold` is the light-paper pull: ink shadows, gold-ink midtones, paper
 * highlights. `accent` is the dark pull: the figure emerges out of the dark
 * paper through a violet midtone into the dark ink. The violet mid is the one
 * value here that is not a token — it is `--accent-strong` darkened to sit
 * between the dark paper and the light, which is what a midtone has to do.
 */
export function goldStops(p: CandidatePalette): DuotoneStops {
  return p.theme === "dark"
    ? { dark: [14, 11, 22], mid: [148, 120, 69], light: [241, 236, 247] }
    : { dark: [37, 22, 51], mid: [148, 120, 69], light: [251, 246, 240] };
}

export function accentStops(p: CandidatePalette): DuotoneStops {
  return p.theme === "dark"
    ? { dark: [14, 11, 22], mid: [70, 52, 122], light: [241, 236, 247] }
    : { dark: [37, 22, 51], mid: [91, 65, 214], light: [251, 246, 240] };
}

/** Pillow's piecewise dark(0) -> mid(128) -> light(255) per-channel LUT. */
function buildLut(stops: DuotoneStops): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] {
  const r = new Uint8ClampedArray(256);
  const g = new Uint8ClampedArray(256);
  const b = new Uint8ClampedArray(256);
  const channels: [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] = [r, g, b];
  for (let t = 0; t < 256; t += 1) {
    const low = t < 128;
    const f = low ? t / 127 : (t - 128) / 127;
    const from = low ? stops.dark : stops.mid;
    const to = low ? stops.mid : stops.light;
    for (let c = 0; c < 3; c += 1) channels[c][t] = Math.round(from[c] + (to[c] - from[c]) * f);
  }
  return channels;
}

/** Pillow's ImageOps.autocontrast: clip `cutoff` percent off each tail, then stretch. */
function autocontrastLut(hist: Uint32Array, total: number, cutoff: number): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256);
  let lo = 0;
  let hi = 255;
  if (cutoff > 0 && total > 0) {
    let budget = Math.floor((total * cutoff) / 100);
    let spent = 0;
    for (lo = 0; lo < 256; lo += 1) {
      spent += hist[lo];
      if (spent > budget) break;
    }
    spent = 0;
    for (hi = 255; hi > 0; hi -= 1) {
      spent += hist[hi];
      if (spent > budget) break;
    }
    budget = 0;
  }
  if (hi <= lo) {
    for (let i = 0; i < 256; i += 1) lut[i] = i;
    return lut;
  }
  const scale = 255 / (hi - lo);
  for (let i = 0; i < 256; i += 1) lut[i] = Math.round((i - lo) * scale);
  return lut;
}

/**
 * The pass. Returns a canvas holding the treated photograph at `w` x `h`, or
 * null when the pixels could not be read (see the module header).
 */
export function duotoneCanvas(
  img: HTMLImageElement,
  w: number,
  h: number,
  stops: DuotoneStops,
  opts?: StippleOptions,
): HTMLCanvasElement | null {
  const width = Math.max(1, Math.round(w));
  const height = Math.max(1, Math.round(h));
  const grid = Math.max(1, Math.round(opts?.grid ?? DEFAULTS.grid));
  const blend = opts?.blend ?? DEFAULTS.blend;
  const contrast = opts?.contrast ?? DEFAULTS.contrast;
  const autocut = opts?.autocut ?? DEFAULTS.autocut;

  let src: ImageData;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;
  try {
    const made = createScratchCanvas(width, height);
    if (!made) return null;
    canvas = made;
    const c = canvas.getContext("2d", { willReadFrequently: true });
    if (!c) return null;
    ctx = c;
    drawImageCover(ctx, img, 0, 0, width, height, opts?.position ?? "top center");
    src = ctx.getImageData(0, 0, width, height);
  } catch {
    // A tainted canvas throws SecurityError here; the caller draws the photo plain.
    return null;
  }

  const px = width * height;
  const data = src.data;

  // ── luminance (ITU-R 601-2, Pillow's own "L" conversion) ──────────────
  const grey = new Uint8ClampedArray(px);
  const hist = new Uint32Array(256);
  for (let i = 0, p = 0; i < px; i += 1, p += 4) {
    const v = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
    const g = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    grey[i] = g;
    hist[g] += 1;
  }

  // ── autocontrast, then contrast about the mean ────────────────────────
  const auto = autocontrastLut(hist, px, autocut);
  let sum = 0;
  for (let i = 0; i < px; i += 1) {
    const v = auto[grey[i]];
    grey[i] = v;
    sum += v;
  }
  if (contrast !== 1) {
    const mean = Math.round(sum / px);
    for (let i = 0; i < px; i += 1) grey[i] = mean + (grey[i] - mean) * contrast;
  }

  // ── the smooth pull ───────────────────────────────────────────────────
  const [lr, lg, lb] = buildLut(stops);

  // ── the stipple: box-downsample, Floyd-Steinberg, nearest upscale ─────
  const sw = Math.max(2, Math.floor(width / grid));
  const sh = Math.max(2, Math.floor(height / grid));
  const small = new Float32Array(sw * sh);
  const cellW = width / sw;
  const cellH = height / sh;
  for (let y = 0; y < sh; y += 1) {
    const y0 = Math.floor(y * cellH);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * cellH));
    for (let x = 0; x < sw; x += 1) {
      const x0 = Math.floor(x * cellW);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * cellW));
      let acc = 0;
      let n = 0;
      for (let yy = y0; yy < y1 && yy < height; yy += 1) {
        for (let xx = x0; xx < x1 && xx < width; xx += 1) {
          acc += grey[yy * width + xx];
          n += 1;
        }
      }
      small[y * sw + x] = n > 0 ? acc / n : 0;
    }
  }
  // Floyd-Steinberg to one bit, in place over the float buffer.
  const bits = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y += 1) {
    for (let x = 0; x < sw; x += 1) {
      const i = y * sw + x;
      const old = small[i];
      const bit = old >= 128 ? 1 : 0;
      bits[i] = bit;
      const err = old - (bit ? 255 : 0);
      if (x + 1 < sw) small[i + 1] += (err * 7) / 16;
      if (y + 1 < sh) {
        if (x > 0) small[i + sw - 1] += (err * 3) / 16;
        small[i + sw] += (err * 5) / 16;
        if (x + 1 < sw) small[i + sw + 1] += err / 16;
      }
    }
  }

  // ── blend the two pulls back into the buffer ──────────────────────────
  const keep = 1 - blend;
  const dotDark = stops.dark;
  const dotLight = stops.light;
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sh - 1, Math.floor((y * sh) / height));
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const g = grey[i];
      const bit = bits[sy * sw + Math.min(sw - 1, Math.floor((x * sw) / width))];
      const dot = bit ? dotLight : dotDark;
      const p = i * 4;
      data[p] = lr[g] * keep + dot[0] * blend;
      data[p + 1] = lg[g] * keep + dot[1] * blend;
      data[p + 2] = lb[g] * keep + dot[2] * blend;
      data[p + 3] = 255;
    }
  }
  ctx.putImageData(src, 0, 0);
  return canvas;
}

export interface DuotoneDrawArgs {
  x: number;
  y: number;
  w: number;
  h: number;
  stops: DuotoneStops;
  /**
   * A soft reveal along one edge, which is how the mockup's hero pulls bleed
   * off the card instead of ending on a hard rectangle. `left` fades IN from
   * the left edge (the figure enters from the right), `right` the mirror.
   */
  fadeFrom?: "left" | "right" | "none";
  /** How far across the region the fade runs, 0..1. */
  fadeSpan?: number;
  /**
   * How the pull sits on the paper, the mockup's own `mix-blend-mode`.
   *
   * `multiply` on light paper and `screen` on dark are what make a screenprint
   * read as INK ON THE STOCK rather than as a photograph pasted over it: the
   * pull's paper-coloured end disappears into the card and only the ink shows.
   * `source-over` is a flat paste, for a pull inside a frame that has its own
   * white border.
   */
  composite?: "multiply" | "screen" | "source-over";
  options?: StippleOptions;
}

/**
 * Draw a treated portrait into a region, degrading to the plain photograph when
 * the pass cannot run. Returns true when the screenprint was applied, so a
 * caller (and a test) can tell the two apart.
 *
 * The edge fade is a `destination-in` gradient on the offscreen canvas: a
 * canvas has no `mask` property, and compositing the alpha on the scratch
 * surface keeps whatever the card has already painted underneath intact.
 */
export function drawDuotonePortrait(ctx: CanvasRenderingContext2D, img: HTMLImageElement, args: DuotoneDrawArgs): boolean {
  const { x, y, w, h } = args;
  const position = args.options?.position ?? "top center";
  const fade = args.fadeFrom ?? "none";
  const treated = duotoneCanvas(img, w, h, args.stops, args.options);

  let surface: HTMLCanvasElement | null = treated;
  if (fade !== "none") {
    if (!surface) {
      surface = createScratchCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
      const sc = surface?.getContext("2d");
      if (!surface || !sc) surface = null;
      else drawImageCover(sc, img, 0, 0, surface.width, surface.height, position);
    }
    const sc = surface?.getContext("2d");
    if (surface && sc) {
      const span = Math.min(1, Math.max(0.02, args.fadeSpan ?? 0.16));
      const grad = sc.createLinearGradient(0, 0, surface.width, 0);
      if (fade === "left") {
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(span, "rgba(0,0,0,1)");
      } else {
        grad.addColorStop(1 - span, "rgba(0,0,0,1)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
      }
      sc.save();
      sc.globalCompositeOperation = "destination-in";
      sc.fillStyle = grad;
      sc.fillRect(0, 0, surface.width, surface.height);
      sc.restore();
    }
  }

  ctx.save();
  ctx.globalCompositeOperation = args.composite ?? "source-over";
  if (surface) ctx.drawImage(surface, x, y);
  else drawImageCover(ctx, img, x, y, w, h, position);
  ctx.restore();
  return treated !== null;
}
