"use client";

import { useEffect, useRef } from "react";
import { fitFontSize, holdFor, inkedPoints, isGreek, orderedAssignment, spreadPick, type Point } from "../../_lib/wordField";
import { WordFieldView } from "../WordFieldView";

/**
 * The hero's word field: a crowd of dots (the voices) gathers into the word
 * and holds it, breathing; the pointer parts the dots it passes. Given more
 * than one word it keeps turning between them while it is on screen, and a tap
 * turns it at once (the page passes one: dLogos).
 *
 * - Pure geometry lives in `_lib/wordField.ts` (tested); this file is the loop.
 * - Gold and violet are the brand's people and shows, teal its fans.
 * - The markup is `WordFieldView` (the server renders it with the first word
 *   as text, which fades out once the canvas has drawn); this island loads
 *   after `load` (`LazyWordField`, `lazy.tsx`).
 * - Reduced motion: the first word is drawn once, still. No loop, no pointer.
 * - The loop stops while the field is off screen or the tab is hidden.
 */

const SERIF = "Georgia, 'Times New Roman', 'Noto Serif', serif";
const PALETTE: readonly { color: string; weight: number }[] = [
  { color: "#ffcc5f", weight: 0.4 },
  { color: "#e0c995", weight: 0.14 },
  { color: "#826bff", weight: 0.26 },
  { color: "#a594ff", weight: 0.13 },
  { color: "#5eead4", weight: 0.07 },
];
const GATHER_MS = 2000;
const MORPH_MS = 1700;
const STAGGER_MS = 560;
const POINTER_RADIUS = 72;
const DAMPING = 0.86;

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** A soft dot: a solid core fading to nothing, drawn once per colour and stamped per particle. */
function makeSprite(color: string, dpr: number): HTMLCanvasElement {
  const size = Math.max(8, Math.ceil(16 * dpr));
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext("2d");
  if (g) {
    const r = size / 2;
    const gradient = g.createRadialGradient(r, r, 0, r, r, r);
    gradient.addColorStop(0, rgba(color, 1));
    gradient.addColorStop(0.32, rgba(color, 0.9));
    gradient.addColorStop(1, rgba(color, 0));
    g.fillStyle = gradient;
    g.fillRect(0, 0, size, size);
  }
  return sprite;
}

function pickTone(): number {
  let roll = Math.random();
  for (let i = 0; i < PALETTE.length; i++) {
    roll -= PALETTE[i].weight;
    if (roll <= 0) return i;
  }
  return 0;
}

export function WordField({ words, hint }: { words: readonly string[]; hint?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wordsKey = words.join("|");

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return undefined;
    const list = wordsKey.split("|");
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const brandFamily = getComputedStyle(wrap).fontFamily || "sans-serif";

    let disposed = false;
    let raf = 0;
    let onScreen = true;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let count = 0;
    let wordIndex = 0;
    let holdEndsAt = 0;
    let last = 0;
    let sprites: HTMLCanvasElement[] = [];
    let targets: Point[][] = [];
    const pointer = { x: 0, y: 0, active: false };

    // Particle state, one slot per particle.
    let px = new Float32Array(0);
    let py = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let tx = new Float32Array(0);
    let ty = new Float32Array(0);
    let ox = new Float32Array(0);
    let oy = new Float32Array(0);
    let startAt = new Float64Array(0);
    let stiffness = new Float32Array(0);
    let radius = new Float32Array(0);
    let alpha = new Float32Array(0);
    let maxAlpha = new Float32Array(0);
    let phase = new Float32Array(0);
    let tone = new Uint8Array(0);

    const fontFor = (word: string, size: number) =>
      isGreek(word) ? `400 ${size}px ${SERIF}` : `300 ${size}px ${brandFamily}`;

    function sample(word: string): Point[] {
      const off = document.createElement("canvas");
      off.width = width;
      off.height = height;
      const g = off.getContext("2d", { willReadFrequently: true });
      if (!g) return [];
      g.font = fontFor(word, 100);
      const size = fitFontSize(g.measureText(word).width, width, height);
      g.font = fontFor(word, size);
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      const m = g.measureText(word);
      // Centre the ink, not the em box: Greek accents and the d's ascender sit high.
      const baseline = height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      g.fillStyle = "#fff";
      g.fillText(word, width / 2, baseline);
      return inkedPoints(g.getImageData(0, 0, width, height).data, width, height, width < 560 ? 3 : 4);
    }

    function allocate(n: number) {
      count = n;
      px = new Float32Array(n);
      py = new Float32Array(n);
      vx = new Float32Array(n);
      vy = new Float32Array(n);
      tx = new Float32Array(n);
      ty = new Float32Array(n);
      ox = new Float32Array(n);
      oy = new Float32Array(n);
      startAt = new Float64Array(n);
      stiffness = new Float32Array(n);
      radius = new Float32Array(n);
      alpha = new Float32Array(n);
      maxAlpha = new Float32Array(n);
      phase = new Float32Array(n);
      tone = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        // Scattered across a field a little wider than the canvas, so the crowd arrives from everywhere.
        px[i] = (Math.random() * 1.3 - 0.15) * width;
        py[i] = (Math.random() * 1.4 - 0.2) * height;
        ox[i] = px[i];
        oy[i] = py[i];
        stiffness[i] = 0.032 + Math.random() * 0.036;
        radius[i] = 0.8 + Math.random() * 1.15;
        maxAlpha[i] = 0.5 + Math.random() * 0.45;
        phase[i] = Math.random() * Math.PI * 2;
        tone[i] = pickTone();
      }
    }

    /** Send every particle to word `index`, left to right when `staggered`. */
    function assign(index: number, now: number, staggered: boolean) {
      const points = spreadPick(targets[index] ?? [], count);
      if (points.length === 0) return;
      const current: Point[] = new Array(count);
      for (let i = 0; i < count; i++) current[i] = { x: px[i], y: py[i] };
      const order = orderedAssignment(current, points);
      for (let i = 0; i < count; i++) {
        const t = points[order[i]];
        ox[i] = tx[i] || px[i];
        oy[i] = ty[i] || py[i];
        tx[i] = t.x + (Math.random() - 0.5) * 1.2;
        ty[i] = t.y + (Math.random() - 0.5) * 1.2;
        startAt[i] = staggered ? now + (t.x / width) * STAGGER_MS + Math.random() * 160 : now;
      }
    }

    let shown = false;
    // A dot's glow, in multiples of its radius: smaller on a phone, whose narrow strokes
    // would otherwise merge into one bright smear.
    let glow = 5;
    function draw() {
      // The server's text gives way only once the canvas has something on it.
      if (!shown) {
        shown = true;
        wrap!.dataset.live = "";
      }
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx!.clearRect(0, 0, width, height);
      ctx!.globalCompositeOperation = "lighter";
      for (let i = 0; i < count; i++) {
        const a = alpha[i];
        if (a <= 0.01) continue;
        const d = radius[i] * glow;
        ctx!.globalAlpha = a;
        ctx!.drawImage(sprites[tone[i]], px[i] - d / 2, py[i] - d / 2, d, d);
      }
      ctx!.globalAlpha = 1;
      ctx!.globalCompositeOperation = "source-over";
    }

    function step(now: number) {
      const dt = Math.min(2.5, Math.max(0.25, (now - last) / 16.67));
      last = now;
      const damp = Math.pow(DAMPING, dt);
      const r2 = POINTER_RADIUS * POINTER_RADIUS;
      for (let i = 0; i < count; i++) {
        const moving = now >= startAt[i];
        const wobble = 0.7;
        const gx = (moving ? tx[i] : ox[i]) + Math.sin(now * 0.0013 + phase[i]) * wobble;
        const gy = (moving ? ty[i] : oy[i]) + Math.cos(now * 0.0011 + phase[i] * 1.3) * wobble;
        let ax = (gx - px[i]) * stiffness[i] * dt;
        let ay = (gy - py[i]) * stiffness[i] * dt;
        if (pointer.active) {
          const dx = px[i] - pointer.x;
          const dy = py[i] - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < r2 && d2 > 0.01) {
            const d = Math.sqrt(d2);
            const force = (1 - d / POINTER_RADIUS) * 2.6 * dt;
            ax += (dx / d) * force;
            ay += (dy / d) * force;
          }
        }
        vx[i] = (vx[i] + ax) * damp;
        vy[i] = (vy[i] + ay) * damp;
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;
        if (alpha[i] < maxAlpha[i]) alpha[i] = Math.min(maxAlpha[i], alpha[i] + 0.022 * dt);
      }
    }

    function turn(now: number) {
      wordIndex = (wordIndex + 1) % list.length;
      assign(wordIndex, now, true);
      holdEndsAt = now + MORPH_MS + holdFor(wordIndex);
    }

    function frame(now: number) {
      raf = 0;
      if (disposed || !onScreen || document.hidden) return;
      if (now >= holdEndsAt && list.length > 1) turn(now);
      step(now);
      draw();
      raf = requestAnimationFrame(frame);
    }

    function run() {
      if (raf || disposed || reduceMotion || !onScreen || document.hidden || count === 0) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    /** Measure, size the canvas, sample every word. Returns false while the field has no size. */
    function layout(): boolean {
      const rect = wrap!.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 40 || h < 40) return false;
      width = w;
      height = h;
      glow = w < 640 ? 3.6 : 5;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      sprites = PALETTE.map((p) => makeSprite(p.color, dpr));
      targets = list.map(sample);
      return targets.some((t) => t.length > 0);
    }

    function placeStill() {
      const points = spreadPick(targets[0] ?? [], count);
      for (let i = 0; i < count; i++) {
        const t = points[i % Math.max(1, points.length)];
        if (!t) continue;
        // A little jitter so the still word reads as a crowd, not a sampling grid.
        px[i] = t.x + (Math.random() - 0.5) * 1.6;
        py[i] = t.y + (Math.random() - 0.5) * 1.6;
        alpha[i] = maxAlpha[i];
      }
      draw();
    }

    let started = false;
    async function start() {
      try {
        await Promise.all([document.fonts?.load(fontFor(list[list.length - 1] ?? "dLogos", 100)), document.fonts?.ready]);
      } catch {
        // A font that fails to load is drawn in its fallback; the field still forms.
      }
      if (disposed || !layout()) return;
      // About one particle per 90 square pixels of field, so a phone's smaller word is not
      // over-packed into a white blur and a wide screen still gets a full crowd.
      allocate(Math.round(Math.min(1700, Math.max(480, (width * height) / 90))));
      started = true;
      if (reduceMotion) {
        placeStill();
      } else {
        const now = performance.now();
        assign(0, now, true);
        holdEndsAt = now + GATHER_MS + holdFor(0);
        run();
      }
    }

    let resizeTimer = 0;
    const resizeObserver = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (disposed || !started) return;
        // Sizing a canvas clears it, so nothing is touched unless the field really changed size:
        // a still (reduced-motion) word has no loop to paint it back.
        const rect = wrap.getBoundingClientRect();
        if (Math.round(rect.width) === width && Math.round(rect.height) === height) return;
        if (!layout()) return;
        if (reduceMotion) placeStill();
        else assign(wordIndex, performance.now(), false);
      }, 160);
    });
    resizeObserver.observe(wrap);

    const intersection = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      if (onScreen) run();
      else stop();
    });
    intersection.observe(wrap);

    const onVisibility = () => (document.hidden ? stop() : run());
    document.addEventListener("visibilitychange", onVisibility);

    const onMove = (event: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active = true;
    };
    const onLeave = () => {
      pointer.active = false;
    };
    const onTap = () => {
      if (reduceMotion || !started || list.length < 2) return;
      turn(performance.now());
      run();
    };
    if (!reduceMotion) {
      wrap.addEventListener("pointermove", onMove);
      wrap.addEventListener("pointerleave", onLeave);
      wrap.addEventListener("click", onTap);
    }

    void start();

    return () => {
      disposed = true;
      stop();
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      wrap.removeEventListener("pointermove", onMove);
      wrap.removeEventListener("pointerleave", onLeave);
      wrap.removeEventListener("click", onTap);
    };
  }, [wordsKey]);

  return <WordFieldView words={words} hint={hint} wrapRef={wrapRef} canvasRef={canvasRef} />;
}
