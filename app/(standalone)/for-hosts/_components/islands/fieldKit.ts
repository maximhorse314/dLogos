/**
 * Shared machinery for the page's two canvases (the hero's orbit and the
 * closing field): sizing, the frame loop and the real photos they draw.
 *
 * - The loop pauses whenever the canvas is off screen or the tab is hidden,
 *   and draws one still frame for visitors who prefer reduced motion.
 * - Photos go through Next's image optimizer: same-origin (so a canvas never
 *   waits on a third-party host), resized to what a 60px mark needs, cached.
 *   A photo that fails simply never arrives; the mark keeps its initials.
 */

export const TAU = Math.PI * 2;

/** Widths the optimizer accepts (next.config.js `images.imageSizes`). */
const SPRITE_WIDTH = 128;

export type Sprite = HTMLImageElement | null;

export function spriteUrl(src: string, width = SPRITE_WIDTH): string {
  return `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
}

/** Loads every URL in parallel; resolves each to the decoded image or null. */
/** A failed photo is tried once more after the image optimizer's per-visitor window (10 s) resets. */
const RETRY_AFTER_MS = 11_000;

/**
 * Loads each photo; a slot whose photo fails resolves `null` (the mark draws
 * its initials). With `onLate`, a failed photo is retried once after
 * RETRY_AFTER_MS, since a 429 from the rate limit is usually just "not yet",
 * and `onLate(index, image)` hands back the photo if the retry loads.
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

/**
 * Runs `then` once, when `el` comes within `margin` of the viewport (at once
 * without IntersectionObserver). The image optimizer allows 200 requests per 10
 * seconds per visitor (Vercel Firewall), so a canvas far down the page fetches
 * its photos when it is about to be seen, not at page load.
 */
export function whenNear(el: Element, then: () => void, margin = "600px"): () => void {
  if (typeof IntersectionObserver === "undefined") {
    then();
    return () => undefined;
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      io.disconnect();
      then();
    },
    { rootMargin: `${margin} 0px` },
  );
  io.observe(el);
  return () => io.disconnect();
}

export interface Size {
  w: number;
  h: number;
}

export interface FieldHandle {
  /** Redraw now (photos or fonts arrived while the loop was paused). */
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
export function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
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
    ground = "#0e0b16",
  }: { x: number; y: number; r: number; alpha: number; sprite: Sprite; initials: string; family: string; ground?: string },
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
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.arc(x, y, r - 2, 0, TAU);
  ctx.fill();

  const inner = r - 3.5;
  if (sprite) {
    ctx.beginPath();
    ctx.arc(x, y, inner, 0, TAU);
    ctx.clip();
    drawCover(ctx, sprite, x, y, inner * 2, inner * 2);
  } else {
    ctx.fillStyle = "rgba(255, 204, 95, 0.12)";
    ctx.beginPath();
    ctx.arc(x, y, inner, 0, TAU);
    ctx.fill();
    ctx.font = `500 ${Math.round(r * 0.78)}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#e3bd6a";
    ctx.fillText(initials, x, y + 1);
  }
  ctx.restore();
}

/** An open seat: a dashed gold circle with a question mark, its dashes drifting. */
export function drawSeat(
  ctx: CanvasRenderingContext2D,
  { x, y, r, alpha, t, family }: { x: number; y: number; r: number; alpha: number; t: number; family: string },
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#0e0b16";
  ctx.beginPath();
  ctx.arc(x, y, r - 1, 0, TAU);
  ctx.fill();
  ctx.setLineDash([4, 4]);
  ctx.lineDashOffset = -t * 6;
  ctx.strokeStyle = "rgba(255, 204, 95, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = `300 ${Math.round(r * 1.1)}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffcc5f";
  ctx.fillText("?", x, y + 1);
  ctx.restore();
}

/**
 * "Your show": a glass tile in the brand violet, at the centre of both fields.
 * A light runs round its border, an equalizer plays inside it, and `pulse`
 * (0 to 1, set when a spark lands) lifts its glow and the bars for a moment.
 */
export function drawShowLive(
  ctx: CanvasRenderingContext2D,
  {
    x,
    y,
    r,
    family,
    fontSize,
    t,
    pulse = 0,
  }: { x: number; y: number; r: number; family: string; fontSize: number; t: number; pulse?: number },
) {
  const glowR = r * (3.3 + 0.5 * pulse);
  const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, glowR);
  glow.addColorStop(0, `rgba(130, 107, 255, ${0.5 + 0.3 * pulse})`);
  glow.addColorStop(0.5, `rgba(109, 40, 217, ${0.16 + 0.12 * pulse})`);
  glow.addColorStop(1, "rgba(109, 40, 217, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, TAU);
  ctx.fill();

  const corner = r * 0.34;
  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, "#c4b5fd");
  rim.addColorStop(0.5, "#8b5cf6");
  rim.addColorStop(1, "#5b21b6");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.roundRect(x - r, y - r, r * 2, r * 2, corner);
  ctx.fill();

  const face = ctx.createLinearGradient(x, y - r, x, y + r);
  face.addColorStop(0, "#2a1f52");
  face.addColorStop(1, "#140f26");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.roundRect(x - r + 2, y - r + 2, r * 2 - 4, r * 2 - 4, corner - 2);
  ctx.fill();
  // Light on glass: a sheen over the upper half of the same face.
  const sheen = ctx.createLinearGradient(x, y - r, x, y + r * 0.1);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.12)");
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fill();

  // The light running round the border (skipped where conic gradients are missing).
  if (typeof ctx.createConicGradient === "function") {
    const sweep = ctx.createConicGradient(t * 1.2, x, y);
    sweep.addColorStop(0, "rgba(237, 233, 254, 0)");
    sweep.addColorStop(0.05, `rgba(237, 233, 254, ${0.8 + 0.2 * pulse})`);
    sweep.addColorStop(0.13, "rgba(237, 233, 254, 0)");
    sweep.addColorStop(1, "rgba(237, 233, 254, 0)");
    ctx.strokeStyle = sweep;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - r + 1, y - r + 1, r * 2 - 2, r * 2 - 2, corner - 1);
    ctx.stroke();
  }

  // Five equalizer bars that never quite settle.
  const bars = 5;
  const barW = r * 0.1;
  const gap = r * 0.075;
  const span = bars * barW + (bars - 1) * gap;
  const floor = y + r * 0.1;
  const tall = r * 0.48;
  const eq = ctx.createLinearGradient(0, floor - tall, 0, floor);
  eq.addColorStop(0, "#ede9fe");
  eq.addColorStop(1, "#8b5cf6");
  ctx.fillStyle = eq;
  for (let i = 0; i < bars; i++) {
    const level =
      0.25 + 0.75 * Math.abs(Math.sin(t * (1.9 + i * 0.41) + i * 1.3)) * (0.6 + 0.4 * Math.sin(t * 0.7 + i * 2.1));
    const barH = Math.max(barW, Math.min(tall, tall * level * (1 + 0.2 * pulse)));
    ctx.beginPath();
    ctx.roundRect(x - span / 2 + i * (barW + gap), floor - barH, barW, barH, barW / 2);
    ctx.fill();
  }

  ctx.font = `500 ${fontSize}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f5efff";
  ctx.fillText("Your show", x, y + r * 0.5);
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
