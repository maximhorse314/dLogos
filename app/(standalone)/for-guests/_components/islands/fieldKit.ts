/**
 * Canvas machinery for the hero: sizing, the frame loop and the real photos
 * and artwork it draws. The loop, sizing and sprite loading match
 * /for-hosts' `fieldKit.ts`; the two fold into one shared module once
 * /for-hosts is reviewed. The centre mark is the guest page's own: "You".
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

export function spriteUrl(src: string, width = SPRITE_WIDTH): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

/** A failed photo is tried once more after the image optimizer's per-visitor window (10 s) resets. */
const RETRY_AFTER_MS = 11_000;

/**
 * Loads every URL in parallel; resolves each to the decoded image or null (the
 * mark draws its initials). With `onLate`, a failed photo is retried once after
 * RETRY_AFTER_MS, since a 429 from the optimizer's rate limit (200 requests per
 * 10 s per visitor) is usually just "not yet", and `onLate(index, image)` hands
 * back the photo if the retry loads. Same as /for-hosts' kit.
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
 * "You": a glass disc in the guests' gold, at the centre of the hero. A light
 * runs round its rim, a bust sits above the word, and `pulse` (0 to 1, set
 * when a spark lands) lifts its glow for a moment.
 */
export function drawYouLive(
  ctx: CanvasRenderingContext2D,
  { x, y, r, family, t, pulse = 0 }: { x: number; y: number; r: number; family: string; t: number; pulse?: number },
) {
  const glowR = r * (3.2 + 0.5 * pulse);
  const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, glowR);
  glow.addColorStop(0, `rgba(255, 204, 95, ${0.34 + 0.22 * pulse})`);
  glow.addColorStop(0.5, `rgba(180, 120, 40, ${0.12 + 0.1 * pulse})`);
  glow.addColorStop(1, "rgba(180, 120, 40, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, TAU);
  ctx.fill();

  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, "#fff0c2");
  rim.addColorStop(0.35, "#ffcc5f");
  rim.addColorStop(0.7, "#b8913f");
  rim.addColorStop(1, "#6f5528");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();

  const face = ctx.createLinearGradient(x, y - r, x, y + r);
  face.addColorStop(0, "#3a2c14");
  face.addColorStop(1, "#140f0a");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(x, y, r - 2.5, 0, TAU);
  ctx.fill();
  // Light on glass: a sheen over the upper half of the same face.
  const sheen = ctx.createLinearGradient(x, y - r, x, y + r * 0.15);
  sheen.addColorStop(0, "rgba(255, 245, 221, 0.16)");
  sheen.addColorStop(1, "rgba(255, 245, 221, 0)");
  ctx.fillStyle = sheen;
  ctx.fill();

  // The light running round the rim (skipped where conic gradients are missing).
  if (typeof ctx.createConicGradient === "function") {
    const sweep = ctx.createConicGradient(t * 1.1, x, y);
    sweep.addColorStop(0, "rgba(255, 245, 221, 0)");
    sweep.addColorStop(0.05, `rgba(255, 245, 221, ${0.85 + 0.15 * pulse})`);
    sweep.addColorStop(0.14, "rgba(255, 245, 221, 0)");
    sweep.addColorStop(1, "rgba(255, 245, 221, 0)");
    ctx.strokeStyle = sweep;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r - 1.2, 0, TAU);
    ctx.stroke();
  }

  // A bust: the head and shoulders of whoever is reading.
  const bust = ctx.createLinearGradient(0, y - r * 0.55, 0, y + r * 0.12);
  bust.addColorStop(0, "#fff5dd");
  bust.addColorStop(1, "#e3bd6a");
  ctx.fillStyle = bust;
  ctx.beginPath();
  ctx.arc(x, y - r * 0.32, r * 0.17, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.1, r * 0.3, r * 0.17, 0, Math.PI, TAU);
  ctx.fill();

  ctx.font = `500 ${Math.round(Math.max(12, Math.min(16, r * 0.27)))}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff5dd";
  ctx.fillText("You", x, y + r * 0.47);
}

/**
 * A show: the violet plate, a dark gap, then the artwork (or initials).
 * `alpha` dims plates on the far side of the orbit; `hit` (0 to 1) rings the
 * plate in teal as a vote lands on it.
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
    hit = 0,
  }: { x: number; y: number; r: number; alpha: number; sprite: Sprite; initials: string; family: string; hit?: number },
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const corner = r * 0.42;
  if (hit > 0) {
    const grow = 3 + (1 - hit) * 7;
    ctx.save();
    ctx.globalAlpha = alpha * hit;
    ctx.strokeStyle = "rgba(94, 234, 212, 0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - r - grow, y - r - grow, (r + grow) * 2, (r + grow) * 2, corner + grow);
    ctx.stroke();
    ctx.restore();
  }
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
