"use client";

import { useEffect, useRef } from "react";
import type { Conversation, FanFace } from "../../_lib/types";
import {
  TAU,
  along,
  canvasFamily,
  cometFade,
  drawComet,
  drawFan,
  drawPerson,
  drawShowMark,
  fitLabel,
  loadSprites,
  runField,
  smooth,
  type Point,
  type Sprite,
} from "../../../_audience/fieldKit";
import s from "../beneficiaries.module.css";

/**
 * The hero: what standing behind a conversation does for a cause, drawn as an
 * orbit around it.
 *
 * - Your cause sits at the centre: a glass diamond in the cause blue, a light
 *   running round its edge.
 * - Real conversations ride the orbit: the most-voted nominations, each a
 *   guest's gold ring beside the show's violet plate, with their real photo
 *   and artwork. A faint thread runs from the cause to each one, brighter for
 *   the conversations with more votes.
 * - Real fans who voted in public leave the conversations at the front and
 *   fly to the cause's heart, a pledge each: the cause glows as one lands and
 *   a ripple crosses the orbit. The conversation passing the front wears its
 *   name.
 * - It sits in the free space beside the copy, measured from the text itself,
 *   and leans a little toward the mouse.
 *
 * The conversations and the faces are live; the flights are a picture of the
 * idea (pledging is a pilot, and the page says so beside the headline).
 */

const TILT = 0.58;
const ROLL = -0.05;
/** Ring radii, in multiples of the orbit's radius R. */
const INNER_RING = 0.56;
const HALO_RING = 1.62;
/** How far the scene reaches sideways, in R: the orbit plus a pair's half width. */
const REACH = 1.32;
/** Clearance for the page header. */
const HEADER = 80;

const PLEDGE_LIFE = 1.7;
const RIPPLE_LIFE = 1.8;
/** A conversation this close to the front (sin of its angle) wears its name, at most this wide. */
const LABEL_FROM = 0.955;
const LABEL_MAX = 260;

interface Layout {
  cx: number;
  cy: number;
  R: number;
}

interface Pair extends Point {
  i: number;
  depth: number;
}

interface Dust {
  a: number;
  r: number;
  sp: number;
  size: number;
  ph: number;
  al: number;
}

interface Pledge {
  pair: number;
  fan: number;
  born: number;
  bend: number;
}

/** The right edge of the copy's actual text, its longest line, rather than of its box. */
function textRight(copy: HTMLElement): number {
  const range = document.createRange();
  let right = copy.getBoundingClientRect().left;
  for (const child of Array.from(copy.children)) {
    range.selectNodeContents(child);
    for (const rect of Array.from(range.getClientRects())) right = Math.max(right, rect.right);
  }
  return right;
}

/**
 * Where the orbit goes. Wide screens: in the free band right of the longest
 * line of copy, eased a little toward the words, vertically between the header
 * and the copy's foot. Narrow screens: centred above the copy.
 */
function placeOrbit(canvas: HTMLCanvasElement, w: number, h: number): Layout {
  const base = Math.min(w, h);
  const cap = Math.min(base * 0.36, 300);
  const fitHeight = (room: number) => (room - 18) / (HALO_RING * TILT);
  const copy = canvas.parentElement?.querySelector<HTMLElement>("[data-hero-copy]");
  if (!copy) return { cx: w * 0.66, cy: h * 0.44, R: Math.min(cap, base * 0.28) };
  const frame = canvas.getBoundingClientRect();
  const box = copy.getBoundingClientRect();
  const top = box.top - frame.top;
  const bottom = box.bottom - frame.top;

  const left = textRight(copy) - frame.left + 48;
  const right = w - 32;
  if (w >= 880 && right - left >= 320) {
    const cy = Math.min(Math.max((HEADER + bottom) / 2, HEADER + 130), h - 130);
    const R = Math.min((right - left) / 2 / REACH, fitHeight(Math.min(cy - HEADER, h - 16 - cy) * 2), cap);
    if (R >= 96) {
      const leftmost = left + R * REACH;
      const middle = (left + right) / 2;
      return { cx: leftmost + (middle - leftmost) * 0.4, cy, R };
    }
  }
  const room = top - 24 - HEADER;
  const R = Math.min((w - 32) / 2 / REACH, fitHeight(room), cap);
  if (R >= 60) return { cx: w / 2, cy: HEADER + room / 2, R };
  // No free space at all (a short, narrow screen): small, behind the top of the hero.
  return { cx: w / 2, cy: Math.max(HEADER + 70, h * 0.28), R: Math.max(44, Math.min((w - 32) / 2 / REACH, 110)) };
}

/** A diamond with softened corners, centred on (x, y), reaching `r` to each point. */
function diamondPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const side = r * Math.SQRT2;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.beginPath();
  ctx.roundRect(-side / 2, -side / 2, side, side, side * 0.16);
  ctx.restore();
}

/** A heart, `size` wide, centred on (x, y). */
function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.36);
  ctx.bezierCurveTo(x - size * 0.58, y - size * 0.02, x - size * 0.3, y - size * 0.52, x, y - size * 0.2);
  ctx.bezierCurveTo(x + size * 0.3, y - size * 0.52, x + size * 0.58, y - size * 0.02, x, y + size * 0.36);
  ctx.closePath();
}

/**
 * "Your cause": a glass diamond in the cause blue. A light runs round its
 * edge, a heart sits above the words, and `pulse` (0 to 1, set when a pledge
 * lands) lifts its glow for a moment.
 */
function drawCause(
  ctx: CanvasRenderingContext2D,
  { x, y, r, t, pulse, family }: { x: number; y: number; r: number; t: number; pulse: number; family: string },
) {
  const glowR = r * (3.1 + 0.6 * pulse);
  const glow = ctx.createRadialGradient(x, y, r * 0.35, x, y, glowR);
  glow.addColorStop(0, `rgba(110, 170, 255, ${0.42 + 0.22 * pulse})`);
  glow.addColorStop(0.5, `rgba(60, 110, 230, ${0.13 + 0.1 * pulse})`);
  glow.addColorStop(1, "rgba(60, 110, 230, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, glowR, 0, TAU);
  ctx.fill();

  const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  rim.addColorStop(0, "#eaf4ff");
  rim.addColorStop(0.35, "#7db8ff");
  rim.addColorStop(0.75, "#3d6fd6");
  rim.addColorStop(1, "#1d3a86");
  ctx.fillStyle = rim;
  diamondPath(ctx, x, y, r);
  ctx.fill();

  const face = ctx.createLinearGradient(x, y - r, x, y + r);
  face.addColorStop(0, "#16274a");
  face.addColorStop(1, "#090d1a");
  ctx.fillStyle = face;
  diamondPath(ctx, x, y, r - 3.5);
  ctx.fill();
  // Light on glass: a sheen over the upper half of the same face.
  const sheen = ctx.createLinearGradient(x, y - r, x, y + r * 0.1);
  sheen.addColorStop(0, "rgba(234, 244, 255, 0.18)");
  sheen.addColorStop(1, "rgba(234, 244, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.fill();

  // The light running round the edge (skipped where conic gradients are missing).
  if (typeof ctx.createConicGradient === "function") {
    const sweep = ctx.createConicGradient(t * 1.05, x, y);
    sweep.addColorStop(0, "rgba(234, 244, 255, 0)");
    sweep.addColorStop(0.05, `rgba(234, 244, 255, ${0.85 + 0.15 * pulse})`);
    sweep.addColorStop(0.14, "rgba(234, 244, 255, 0)");
    sweep.addColorStop(1, "rgba(234, 244, 255, 0)");
    ctx.strokeStyle = sweep;
    ctx.lineWidth = 2;
    diamondPath(ctx, x, y, r - 1.6);
    ctx.stroke();
  }

  const heart = ctx.createLinearGradient(0, y - r * 0.42, 0, y - r * 0.04);
  heart.addColorStop(0, "#eaf4ff");
  heart.addColorStop(1, "#8cbcff");
  ctx.fillStyle = heart;
  heartPath(ctx, x, y - r * 0.2, r * 0.3);
  ctx.fill();

  ctx.font = `500 ${Math.round(Math.max(12, Math.min(16, r * 0.24)))}px ${family}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#eaf4ff";
  ctx.fillText("Your cause", x, y + r * 0.2);
}

export function HeroField({ conversations, fans }: { conversations: Conversation[]; fans: FanFace[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || conversations.length === 0) return;
    const host = canvas.parentElement;
    let guestSprites: Sprite[] = conversations.map(() => null);
    let showSprites: Sprite[] = conversations.map(() => null);
    let fanSprites: Sprite[] = fans.map(() => null);
    let family = canvasFamily(canvas);

    let layout: Layout | null = null;
    let target: Layout | null = null;
    let measuredAt = -Infinity;
    let sizeKey = "";
    const dust: Dust[] = [];
    const pledges: Pledge[] = [];
    const ripples: number[] = [];
    const lit = conversations.map(() => 0);
    // A square root keeps the quieter conversations visible next to the loudest one.
    const topVotes = Math.max(1, ...conversations.map((c) => c.votes));
    const weights = conversations.map((c) => Math.sqrt(Math.max(0, c.votes) / topVotes));
    let nextPledge = 2.3;
    let nextFan = 0;
    let pulse = 0;
    let lastT = 0;
    const pointer = { x: 0, y: 0 };
    const lean = { x: 0, y: 0 };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || !host) return;
      const rect = host.getBoundingClientRect();
      pointer.x = (event.clientX - rect.left) / rect.width - 0.5;
      pointer.y = (event.clientY - rect.top) / rect.height - 0.5;
    };
    const onLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };
    host?.addEventListener("pointermove", onMove, { passive: true });
    host?.addEventListener("pointerleave", onLeave);

    const field = runField(
      canvas,
      (ctx, t, { w, h }) => {
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = "round";
        const dt = Math.min(0.05, Math.max(0, t - lastT));
        lastT = t;
        const base = Math.min(w, h);

        // Re-measure twice a second (fonts can still move the copy) and ease toward it.
        const key = `${Math.round(w)}x${Math.round(h)}`;
        if (key !== sizeKey || t - measuredAt > 0.5 || !target) {
          target = placeOrbit(canvas, w, h);
          measuredAt = t;
          // Where the orbit settles ("cx cy R", canvas px): lets a layout check prove it clears the copy.
          canvas.dataset.orbit = `${Math.round(target.cx)} ${Math.round(target.cy)} ${Math.round(target.R)}`;
        }
        if (key !== sizeKey || !layout || dt === 0) {
          layout = { ...target };
          if (key !== sizeKey) {
            sizeKey = key;
            dust.length = 0;
            const count = Math.round(Math.min(190, Math.max(80, (w * h) / 7500)));
            for (let k = 0; k < count; k++) {
              dust.push({
                a: Math.random() * TAU,
                r: 0.3 + Math.random() * 2.2,
                sp: (0.015 + Math.random() * 0.04) * (Math.random() < 0.5 ? 1 : -1),
                size: 0.5 + Math.random() * 1.3,
                ph: Math.random() * TAU,
                al: 0.12 + Math.random() * 0.3,
              });
            }
          }
        } else {
          layout.cx += (target.cx - layout.cx) * 0.15;
          layout.cy += (target.cy - layout.cy) * 0.15;
          layout.R += (target.R - layout.R) * 0.15;
        }

        lean.x += (pointer.x - lean.x) * Math.min(1, dt * 3);
        lean.y += (pointer.y - lean.y) * Math.min(1, dt * 3);
        const R = layout.R;
        const cx = layout.cx + lean.x * 18;
        const cy = layout.cy + lean.y * 12;
        const tilt = TILT + lean.y * 0.06;
        const roll = ROLL + lean.x * 0.07;
        const cosRoll = Math.cos(roll);
        const sinRoll = Math.sin(roll);
        const at = (a: number, radius: number) => {
          const ex = Math.cos(a) * radius;
          const ey = Math.sin(a) * radius * tilt;
          return { x: cx + ex * cosRoll - ey * sinRoll, y: cy + ex * sinRoll + ey * cosRoll, depth: Math.sin(a) };
        };

        // Dust: a slow, cool nebula around the cause.
        for (const d of dust) {
          const a = d.a + t * d.sp;
          const rr = d.r * R * (1 + 0.03 * Math.sin(t * 0.5 + d.ph));
          ctx.fillStyle = `rgba(190, 205, 235, ${d.al * (0.65 + 0.35 * Math.sin(t * 1.2 + d.ph))})`;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.72, d.size, 0, TAU);
          ctx.fill();
        }

        // The halo ring, fading out toward its sides rather than meeting the screen edge.
        const haloFade = ctx.createRadialGradient(cx, cy, HALO_RING * R * tilt, cx, cy, HALO_RING * R);
        haloFade.addColorStop(0, "rgba(125, 184, 255, 0.16)");
        haloFade.addColorStop(1, "rgba(125, 184, 255, 0)");
        ctx.setLineDash([2, 9]);
        ctx.strokeStyle = haloFade;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, HALO_RING * R, HALO_RING * R * tilt, roll, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // A pool of blue light on the orbital plane, under the cause.
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(roll);
        ctx.scale(1, tilt);
        const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.15);
        pool.addColorStop(0, "rgba(90, 150, 255, 0.17)");
        pool.addColorStop(0.55, "rgba(94, 234, 212, 0.05)");
        pool.addColorStop(1, "rgba(94, 234, 212, 0)");
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.15, 0, TAU);
        ctx.fill();
        ctx.restore();

        pulse = Math.max(0, pulse - dt * 1.2);
        for (let i = 0; i < lit.length; i++) lit[i] = Math.max(0, lit[i] - dt * 1.1);
        const pairs: Pair[] = conversations.map((_, i) => ({ i, ...at(t * 0.1 + (i / conversations.length) * TAU, R) }));

        // A pledge leaves a conversation at the front, carried by the next fan in line.
        if (t >= nextPledge) {
          const front = pairs.filter((p) => p.depth > 0.1);
          if (front.length > 0) {
            const from = front[Math.floor(Math.random() * front.length)];
            pledges.push({ pair: from.i, fan: fans.length > 0 ? nextFan++ % fans.length : -1, born: t, bend: (Math.random() - 0.5) * 0.55 });
            lit[from.i] = 1;
          }
          nextPledge = t + 0.9 + Math.random() * 0.9;
        }

        const causeR = Math.min(76, Math.max(36, R * 0.32));
        const cause: Point = { x: cx, y: cy - causeR * 0.12 + Math.sin(t * 0.9) * 2 };

        // Threads: the cause to each conversation, brighter for more votes and while a pledge leaves it.
        for (const p of pairs) {
          const near = (p.depth + 1) / 2;
          const glow = lit[p.i];
          const weight = weights[p.i];
          const thread = ctx.createLinearGradient(cause.x, cause.y, p.x, p.y);
          thread.addColorStop(0, `rgba(125, 184, 255, ${Math.min(0.75, (0.05 + 0.2 * weight) * (0.5 + 0.5 * near) + 0.4 * glow)})`);
          thread.addColorStop(1, `rgba(255, 204, 95, ${Math.min(0.6, (0.04 + 0.14 * weight) * (0.5 + 0.5 * near) + 0.3 * glow)})`);
          ctx.strokeStyle = thread;
          ctx.lineWidth = 0.6 + 1 * weight + 1.1 * glow;
          ctx.beginPath();
          ctx.moveTo(cause.x, cause.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }

        // Rings: back halves now, front halves after the cause.
        const ringsPass = (front: boolean) => {
          const [from, to] = front ? [0, Math.PI] : [Math.PI, TAU];
          const ellipse = (radius: number) => {
            ctx.beginPath();
            ctx.ellipse(cx, cy, radius, radius * tilt, roll, from, to);
            ctx.stroke();
          };
          ctx.lineWidth = 1;
          ctx.strokeStyle = `rgba(125, 184, 255, ${front ? 0.16 : 0.07})`;
          ellipse(INNER_RING * R);
          ctx.strokeStyle = `rgba(160, 196, 255, ${front ? 0.3 : 0.11})`;
          ellipse(R);

          // A light travelling the orbit, its tail fading behind it.
          const headA = t * 0.4;
          const steps = 16;
          for (let k = 0; k < steps; k++) {
            const a0 = headA - (k + 1) * 0.07;
            const a1 = headA - k * 0.07;
            const mid = ((((a0 + a1) / 2) % TAU) + TAU) % TAU;
            if (mid > Math.PI === front) continue;
            ctx.strokeStyle = `rgba(214, 232, 255, ${(front ? 0.7 : 0.35) * (1 - k / steps)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(cx, cy, R, R * tilt, roll, a0, a1);
            ctx.stroke();
          }

          // A ripple per landed pledge: a ring growing out of the cause.
          for (const born of ripples) {
            const p = Math.max(0, (t - born) / RIPPLE_LIFE);
            if (p >= 1) continue;
            ctx.strokeStyle = `rgba(150, 200, 255, ${0.4 * Math.pow(1 - p, 1.5)})`;
            ctx.lineWidth = 1.4;
            ellipse(causeR * 0.9 + p * R * 1.3);
          }
        };

        const markR = Math.max(13, base * 0.026);
        const drawPair = (p: Pair) => {
          const near = (p.depth + 1) / 2;
          const r = markR * (0.76 + 0.24 * near);
          const alpha = 0.5 + 0.5 * near;
          const gap = r * 1.18;
          const conversation = conversations[p.i];
          ctx.save();
          ctx.globalAlpha = alpha * (0.45 + 0.4 * lit[p.i]);
          ctx.strokeStyle = "rgba(255, 204, 95, 0.9)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x - gap + r, p.y);
          ctx.lineTo(p.x + gap - r, p.y);
          ctx.stroke();
          ctx.restore();
          drawPerson(ctx, { x: p.x - gap, y: p.y, r, alpha, sprite: guestSprites[p.i] ?? null, initials: conversation.guestInitials, family });
          drawShowMark(ctx, { x: p.x + gap, y: p.y, r, alpha, sprite: showSprites[p.i] ?? null, initials: conversation.showInitials, family });
        };

        const ordered = [...pairs].sort((p, q) => p.depth - q.depth);
        ringsPass(false);
        for (const p of ordered) if (p.depth <= 0) drawPair(p);

        drawCause(ctx, { x: cause.x, y: cause.y, r: causeR * (1 + 0.04 * pulse), t, pulse, family });

        ringsPass(true);
        for (const p of ordered) if (p.depth > 0) drawPair(p);

        // Pledges: a fan leaves a conversation and lands on the cause's heart.
        const fanR = Math.max(8, base * 0.017);
        const heart: Point = { x: cause.x, y: cause.y - causeR * 0.2 };
        for (let k = pledges.length - 1; k >= 0; k--) {
          const pledge = pledges[k];
          const progress = (t - pledge.born) / PLEDGE_LIFE;
          if (progress >= 1) {
            pulse = 1;
            ripples.push(t);
            pledges.splice(k, 1);
            continue;
          }
          const from = pairs[pledge.pair];
          const start = { x: from.x, y: from.y - markR * 0.9 };
          const points = Array.from({ length: 10 }, (_, k2) =>
            along(start, heart, pledge.bend, smooth(Math.max(0, progress - k2 * 0.03))),
          );
          const fade = cometFade(progress);
          drawComet(ctx, points, "94, 234, 212", 3, fade);
          const sprite = pledge.fan >= 0 ? fanSprites[pledge.fan] ?? null : null;
          if (sprite) {
            // The fan rides the head of its pledge and is gone before it reaches the diamond's
            // words; the comet's glow carries the last stretch into the heart.
            const enter = Math.min(1, Math.max(0, (progress - 0.62) / 0.2));
            drawFan(ctx, {
              x: points[0].x,
              y: points[0].y,
              r: fanR * (0.7 + 0.5 * Math.sin(progress * Math.PI)),
              alpha: fade * (1 - enter),
              sprite,
            });
          }
        }
        while (ripples.length > 0 && t - ripples[0] > RIPPLE_LIFE) ripples.shift();

        // The conversation passing the front wears its name.
        const lead = pairs.reduce((best, p) => (p.depth > best.depth ? p : best));
        if (lead.depth > LABEL_FROM) {
          const conversation = conversations[lead.i];
          const alpha = Math.min(1, (lead.depth - LABEL_FROM) / 0.025);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `500 12px ${family}`;
          const label = fitLabel(ctx, `${conversation.guest} on ${conversation.show}`, LABEL_MAX);
          const width = ctx.measureText(label).width + 22;
          const height = 24;
          const lx = lead.x - width / 2;
          const ly = lead.y + markR + 10;
          ctx.fillStyle = "rgba(14, 11, 22, 0.88)";
          ctx.beginPath();
          ctx.roundRect(lx, ly, width, height, height / 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(160, 196, 255, 0.42)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(lx + 0.5, ly + 0.5, width - 1, height - 1, height / 2);
          ctx.stroke();
          ctx.fillStyle = "#eef5ff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, lead.x, ly + height / 2 + 0.5);
          ctx.restore();
        }
      },
      { maxDpr: 2, startAt: 4 },
    );

    let alive = true;
    // A photo the rate limit turned away comes back once its window resets (fieldKit).
    const late = (list: () => Sprite[]) => (i: number, image: HTMLImageElement) => {
      if (!alive) return;
      list()[i] = image;
      field.redraw();
    };
    void Promise.all([
      loadSprites(conversations.map((c) => c.guestImage), late(() => guestSprites)),
      loadSprites(conversations.map((c) => c.showImage), late(() => showSprites)),
      loadSprites(fans.map((fan) => fan.image), late(() => fanSprites)),
    ]).then(([guests, shows, faces]) => {
      if (!alive) return;
      guestSprites = guests;
      showSprites = shows;
      fanSprites = faces;
      field.redraw();
    });
    void document.fonts?.ready.then(() => {
      if (!alive) return;
      family = canvasFamily(canvas);
      field.redraw();
    });

    return () => {
      alive = false;
      field.stop();
      host?.removeEventListener("pointermove", onMove);
      host?.removeEventListener("pointerleave", onLeave);
    };
  }, [conversations, fans]);

  return <canvas ref={ref} className={s.heroCanvas} aria-hidden="true" />;
}
