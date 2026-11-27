/**
 * Canvas Share — Drawing Utilities
 *
 * Shared primitives for all share template variants:
 * - drawImageCover: CSS object-fit:cover equivalent
 * - drawMaskedImage: gradient mask via offscreen canvas + destination-in
 * - drawRoundedRect: rounded rectangle path
 * - drawGradientBar: accent bars (top/bottom/left)
 * - drawDLogosLockup: brand mark + text
 * - text helpers with shadow/glow support
 */

/** Where `cover` anchors the crop. */
export type ObjectPosition = "top center" | "center";

// ─── Constants ──────────────────────────────────────────────────────────────

export const W = 1200;
export const H = 630;
export const GOLD_MID = "#FFCC5F";

// ─── Image Drawing ──────────────────────────────────────────────────────────

/**
 * Draw an image with CSS object-fit:cover behavior.
 * Calculates source crop rect to fill destination while maintaining aspect ratio.
 */
export function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  position: ObjectPosition = "center"
): void {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const destRatio = dw / dh;

  let sx: number, sy: number, sw: number, sh: number;

  if (imgRatio > destRatio) {
    // Image wider than dest — crop sides
    sh = img.naturalHeight;
    sw = sh * destRatio;
    sx = (img.naturalWidth - sw) / 2;
    sy = 0;
  } else {
    // Image taller than dest — crop top/bottom
    sw = img.naturalWidth;
    sh = sw / destRatio;
    sx = 0;
    sy = position === "top center" ? 0 : (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

/**
 * Draw an image with a gradient mask applied.
 * Uses an offscreen canvas with globalCompositeOperation: destination-in.
 *
 * @param maskGradientFn - receives the offscreen context and dimensions,
 *   should fill a gradient where opaque = visible, transparent = hidden.
 */
/**
 * Trace a rounded rect path (does not fill/stroke).
 */
export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

/**
 * Fill a rounded rect with a solid color or gradient.
 */
export function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient
): void {
  roundedRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

// ─── Gradient Bars ──────────────────────────────────────────────────────────

/** Horizontal accent bar with fade-in/out edges. */
/** Vertical accent bar (left edge). */
interface TextOptions {
  font: string;
  color: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  letterSpacing?: number;
  maxWidth?: number;
  shadow?: {
    color: string;
    blur: number;
    offsetX?: number;
    offsetY?: number;
  };
}

/**
 * Draw text with optional shadow/glow and letter spacing.
 */
export function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: TextOptions
): number {
  ctx.save();
  ctx.font = opts.font;
  ctx.fillStyle = opts.color;
  ctx.textAlign = opts.align ?? "left";
  ctx.textBaseline = opts.baseline ?? "alphabetic";

  if (opts.shadow) {
    ctx.shadowColor = opts.shadow.color;
    ctx.shadowBlur = opts.shadow.blur;
    ctx.shadowOffsetX = opts.shadow.offsetX ?? 0;
    ctx.shadowOffsetY = opts.shadow.offsetY ?? 0;
  }

  if (opts.letterSpacing && opts.letterSpacing !== 0) {
    // Character-by-character for letter spacing
    const chars = text.split("");
    let cx = x;
    // Adjust for center/right alignment
    if (opts.align === "center" || opts.align === "right") {
      let totalW = 0;
      for (const ch of chars) {
        totalW += ctx.measureText(ch).width + opts.letterSpacing;
      }
      totalW -= opts.letterSpacing; // Remove last spacing
      if (opts.align === "center") cx = x - totalW / 2;
      else cx = x - totalW;
      ctx.textAlign = "left";
    }
    for (const ch of chars) {
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + opts.letterSpacing;
    }
  } else {
    ctx.fillText(text, x, y, opts.maxWidth);
  }

  const width = ctx.measureText(text).width;
  ctx.restore();
  return width;
}

/**
 * Measure text width with the given font.
 */
export function measureText(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: string
): number {
  ctx.save();
  ctx.font = font;
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

// ─── Brand Lockup ───────────────────────────────────────────────────────────

/**
 * Draw the dLogos brand lockup (logo SVG + "dLogos" text).
 * Returns the total width drawn.
 */
/** "#rrggbb" → "rgba(r,g,b,a)", for a glow or for fading a colour to nothing. */
export function hexToRgba(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ─── Elliptical Radial Gradient ─────────────────────────────────────────────

/**
 * Draw an elliptical radial gradient.
 * Canvas only supports circular gradients, so we use scale transforms.
 */
export function drawEllipticalGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  stops: [number, string][],
  compositeOp?: GlobalCompositeOperation
): void {
  ctx.save();

  if (compositeOp) ctx.globalCompositeOperation = compositeOp;

  // Scale y to create ellipse from circle
  const ratio = ry / rx;
  ctx.translate(cx, cy);
  ctx.scale(1, ratio);

  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }

  ctx.fillStyle = grad;
  ctx.fillRect(-rx, -rx, rx * 2, rx * 2);

  ctx.restore();
}

// ─── Vignette / Overlay ─────────────────────────────────────────────────────

/** Draw a vertical gradient overlay (e.g. top/bottom vignette). */
/**
 * Draw a sponsor footer strip at the bottom of a share card.
 * Renders: accent bar + "Sponsored by" + logo + name.
 * Call at the end of any tone draw function when sponsor data is present.
 */
