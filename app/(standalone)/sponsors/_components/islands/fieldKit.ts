/**
 * The hero canvas's frame loop: sizing, the loop and its pauses. The same
 * runner /for-hosts and /for-guests use (their `fieldKit.ts`), cut to what an
 * image-free canvas needs; the persona pages fold these into one shared
 * module later (docs/tech-debt.md).
 *
 * The loop pauses whenever the canvas is off screen or the tab is hidden, and
 * draws one still frame for visitors who prefer reduced motion.
 */

export const TAU = Math.PI * 2;

export interface Size {
  w: number;
  h: number;
}

export interface FieldHandle {
  /** Redraw now (fonts arrived while the loop was paused). */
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
