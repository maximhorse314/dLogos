/**
 * Canvas machinery for the persona pages' animated fields: sizing, the frame
 * loop, the real photos and artwork they draw, the house marks (a person's
 * gold ring, a show's violet plate, a fan's teal hexagon) and the comet a
 * vote or a pledge travels as. /for-hosts and /for-guests still carry their
 * own copies (docs/tech-debt.md); new pages import these.
 *
 * - The loop pauses whenever the canvas is off screen or the tab is hidden,
 *   and draws one still frame for visitors who prefer reduced motion.
 * - Images go through Next's image optimizer: same-origin (so a canvas never
 *   waits on a third-party host), resized to what a small mark needs, cached.
 *   An image that fails is tried once more after the optimizer's rate window;
 *   if that fails too, the mark keeps its initials.
 */

export const TAU = Math.PI * 2;

/** Widths the optimizer accepts (next.config.js `images.imageSizes`). */
const SPRITE_WIDTH = 128;

export type Sprite = HTMLImageElement | null;

/**
 * The optimizer URL a canvas draws a photo from. Markup that shows the same
 * photo uses the same URL, so the browser serves it from cache instead of
 * spending another of the Vercel Firewall's 50 optimizer requests per 10 s.
 */
export function spriteUrl(src: string, width = SPRITE_WIDTH): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

/** A failed photo is tried once more after the image optimizer's per-visitor window (10 s) resets. */
const RETRY_AFTER_MS = 11_000;

/**
 * Loads every URL in parallel; resolves each to the decoded image or null (the
 * mark draws its initials). With `onLate`, a failed photo is retried once after
 * RETRY_AFTER_MS, since a 429 from the optimizer's rate limit is usually just
 * "not yet", and `onLate(index, image)` hands back the photo if the retry loads.
 */
export function loadSprites(
  urls: (string | null)[],
  onLate?: (index: number, image: HTMLImageElement) => void,
): Promise<Sprite[]> {
  return Promise.all(
    urls.map(
      (src, index) =>
        new Promise<Sprite>((resolve) => {
          if (!src) return resolve(null);
          const img = new Image();
          img.decoding = "async";
          img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
          img.onerror = () => {
            resolve(null);
            if (!onLate) return;
            window.setTimeout(() => {
              const retry = new Image();
              retry.decoding = "async";
              retry.onload = () => {
                if (retry.naturalWidth > 0) onLate(index, retry);
              };
              retry.src = spriteUrl(src);
            }, RETRY_AFTER_MS);
          };
          img.src = spriteUrl(src);
        }),
    ),
  );
}

export interface Size {
  w: number;
  h: number;
}

export interface FieldHandle {
  /** Redraw now (images or fonts arrived while the loop was paused). */
  redraw: () => void;
  stop: () => void;
}

/**
 * Runs `draw(ctx, t, size)` on every frame while the canvas is visible.
 * `t` is seconds of animation time; it starts at `startAt` so the first frame
 * is already a composed scene rather than everything stacked at time zero.
 */
export function runField(
  canvas: HTMLCanvasElement,
  draw: (ctx: CanvasRenderingContext2D, t: number, size: Size) => void,
  { maxDpr = 2, startAt = 2 }: { maxDpr?: number; startAt?: number } = {},
): FieldHandle {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { redraw: () => undefined, stop: () => undefined };

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const size: Size = { w: 0, h: 0 };
  let t = startAt;
  let last = 0;
  let raf = 0;
  let onScreen = true;
  let dead = false;

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    size.w = Math.max(240, rect.width);
    size.h = Math.max(240, rect.height);
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const frame = () => draw(ctx, t, size);

  const tick = (now: number) => {
    if (dead) return;
    // A frame's timestamp can precede the performance.now() read in `play`, so the
    // first step after a resume may be negative; time never runs backwards here.
    t += Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    frame();
    raf = requestAnimationFrame(tick);
  };
  const play = () => {
    if (dead || reduce || raf || !onScreen || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const pause = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const resizeObserver = new ResizeObserver(() => {
    resize();
    frame();
  });
  resizeObserver.observe(canvas);

  // A generous margin starts the loop just before the canvas scrolls in.
  const visibility = new IntersectionObserver(
    ([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) play();
      else pause();
    },
    { rootMargin: "160px 0px" },
  );
  visibility.observe(canvas);

  const onVisibility = () => (document.hidden ? pause() : play());
  document.addEventListener("visibilitychange", onVisibility);

  resize();
  frame();
  play();

  return {
    redraw: () => {
      if (!raf) frame();
    },
    stop: () => {
      dead = true;
      pause();
      resizeObserver.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}

/** The page's display face as canvas text needs it: the resolved family list next/font generated. */
export function canvasFamily(canvas: HTMLCanvasElement): string {
  return getComputedStyle(canvas).fontFamily || "system-ui, sans-serif";
}

/** A pointy-top hexagon path (the fan mark), radius `r`. */
function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 3;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Draws `img` to cover a w×h box centred on (x, y), inside whatever clip is active. */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, x - dw / 2, y - dh / 2, dw, dh);
}

/**
 * A person: the gold ring, a dark gap, then the photo (or initials). `alpha`
 * dims marks on the far side of an orbit.
 */
export function drawPerson(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    r,
    alpha,
    sprite,
    initials,
    family,
  }: { x: number; y: number; r: number; alpha: number; sprite: Sprite; initials: string; family: string },
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const ring = ctx.createLinearGradient(x - r, y, x + r, y);
  ring.addColorStop(0, "#947845");
  ring.addColorStop(0.5, "#ffcc5f");
  ring.addColorStop(1, "#e0c995");
  ctx.fillStyle = ring;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#0e0b16";
  ctx.beginPath();
  ctx.arc(x, y, r - 2, 0, TAU);
  ctx.fill();

  const inner = r - 3.5;
  ctx.beginPath();
  ctx.arc(x, y, inner, 0, TAU);
  if (sprite) {
    ctx.clip();
    drawCover(ctx, sprite, x, y, inner * 2, inner * 2);
  } else {
    ctx.fillStyle = "rgba(255, 204, 95, 0.12)";
    ctx.fill();
    ctx.font = `500 ${Math.round(r * 0.7)}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e3bd6a";
    ctx.fillText(initials, x, y + 1);
  }
  ctx.restore();
}

/**
 * A show: the violet plate, a dark gap, then the artwork (or initials).
 * `alpha` dims plates on the far side of an orbit.
 */
export function drawShowMark(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    r,
    alpha,
    sprite,
    initials,
    family,
  }: { x: number; y: number; r: number; alpha: number; sprite: Sprite; initials: string; family: string },
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const corner = r * 0.42;
  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, "#a78bfa");
  rim.addColorStop(0.5, "#7c3aed");
  rim.addColorStop(1, "#6d28d9");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.roundRect(x - r, y - r, r * 2, r * 2, corner);
  ctx.fill();
  ctx.fillStyle = "#0e0b16";
  ctx.beginPath();
  ctx.roundRect(x - r + 2, y - r + 2, r * 2 - 4, r * 2 - 4, corner - 2);
  ctx.fill();

  // Concentric: the inner radius is the rim's minus the gap.
  const inset = 3.5;
  const side = r * 2 - inset * 2;
  ctx.beginPath();
  ctx.roundRect(x - r + inset, y - r + inset, side, side, Math.max(2, corner - inset));
  if (sprite) {
    ctx.clip();
    drawCover(ctx, sprite, x, y, side, side);
  } else {
    ctx.fillStyle = "rgba(130, 107, 255, 0.24)";
    ctx.fill();
    ctx.font = `500 ${Math.round(r * 0.62)}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#c4b5fd";
    ctx.fillText(initials, x, y + 1);
  }
  ctx.restore();
}

/** A fan: a teal hexagon with the photo inside, or a plain translucent one. */
export function drawFan(
  ctx: CanvasRenderingContext2D,
  { x, y, r, alpha, sprite }: { x: number; y: number; r: number; alpha: number; sprite: Sprite },
) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  hexPath(ctx, x, y, r);
  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, "#99f6e4");
  rim.addColorStop(0.5, "#2dd4bf");
  rim.addColorStop(1, "#0f766e");
  ctx.fillStyle = rim;
  ctx.fill();
  hexPath(ctx, x, y, r - 1.6);
  if (sprite) {
    ctx.save();
    ctx.clip();
    drawCover(ctx, sprite, x, y, r * 2, r * 2);
    ctx.restore();
  } else {
    ctx.fillStyle = "rgba(14, 11, 22, 0.75)";
    ctx.fill();
    hexPath(ctx, x, y, r - 1.6);
    ctx.fillStyle = "rgba(94, 234, 212, 0.22)";
    ctx.fill();
  }
  ctx.restore();
}

export interface Point {
  x: number;
  y: number;
}

/** A point on a quadratic arc from `a` to `b`, its midpoint pushed sideways by `bend`. */
export function along(a: Point, b: Point, bend: number, e: number): Point {
  const mx = (a.x + b.x) / 2 - (b.y - a.y) * bend;
  const my = (a.y + b.y) / 2 + (b.x - a.x) * bend;
  return {
    x: (1 - e) * (1 - e) * a.x + 2 * (1 - e) * e * mx + e * e * b.x,
    y: (1 - e) * (1 - e) * a.y + 2 * (1 - e) * e * my + e * e * b.y,
  };
}

export const smooth = (p: number) => p * p * (3 - 2 * p);

/** In over the first half of a flight, out over the second; 0 outside [0, 1]. */
export const cometFade = (progress: number) => Math.sqrt(Math.max(0, Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI)));

/** A comet: a glowing head on `rgb` with a tapering tail through the earlier points. */
export function drawComet(ctx: CanvasRenderingContext2D, points: Point[], rgb: string, head: number, fade: number) {
  // A NaN alpha makes addColorStop throw, which would stop the loop.
  fade = Math.min(1, Math.max(0, fade || 0));
  if (fade === 0) return;
  for (let k = 1; k < points.length; k++) {
    const left = 1 - k / points.length;
    ctx.strokeStyle = `rgba(${rgb}, ${0.55 * fade * left})`;
    ctx.lineWidth = Math.max(0.6, head * 0.75 * left);
    ctx.beginPath();
    ctx.moveTo(points[k - 1].x, points[k - 1].y);
    ctx.lineTo(points[k].x, points[k].y);
    ctx.stroke();
  }
  const { x, y } = points[0];
  const glow = ctx.createRadialGradient(x, y, 0, x, y, head * 2.4);
  glow.addColorStop(0, `rgba(255, 250, 235, ${0.95 * fade})`);
  glow.addColorStop(0.35, `rgba(${rgb}, ${0.6 * fade})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, head * 2.4, 0, TAU);
  ctx.fill();
}

/** The text as drawn in the current font, cut with an ellipsis to fit `max` pixels. */
export function fitLabel(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}
