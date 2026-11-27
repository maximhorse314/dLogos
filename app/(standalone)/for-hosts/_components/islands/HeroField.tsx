"use client";

import { useEffect, useRef } from "react";
import type { FanFace, GuestFace } from "../../_lib/types";
import {
  TAU,
  canvasFamily,
  drawFan,
  drawPerson,
  drawSeat,
  drawShowLive,
  loadSprites,
  runField,
  type Sprite,
} from "./fieldKit";
import s from "../shows.module.css";

/**
 * The hero: what a nomination does, drawn as an orbit around your show.
 *
 * - The people fans nominate most ride the inner orbit (every face is real;
 *   the dashed seats are guests nobody has asked for yet). Real fans who
 *   voted in public ride the outer orbit.
 * - Teal votes travel from fans to guests. Now and then a gold spark leaves a
 *   guest at the front and lands on your show, which pulses and sends a
 *   ripple across the rings. The seat passing the front wears its name.
 * - The rings are drawn in halves, so they pass behind the show and in front
 *   of it, and every mark is sorted by depth. The scene leans a little toward
 *   the mouse.
 * - It sits in the free space beside the copy, measured from the text itself
 *   (not its 720px box), and the fan ring never leaves the screen; the faint
 *   halo ring fades out at its sides instead of being cut off.
 */

/** Ten seats on the inner orbit: six people, four open. */
const SEATS = ["guest", "open", "guest", "guest", "open", "guest", "open", "guest", "guest", "open"] as const;
const FAN_SEATS = 14;

const TILT = 0.56;
const ROLL = -0.06;
/** Ring radii, in multiples of the guest orbit's radius R. */
const INNER_RING = 0.62;
const FAN_RING = 1.4;
const HALO_RING = 1.85;
/** How far the scene reaches sideways, in R: the fan ring plus its marks. */
const REACH = 1.5;
/** Clearance for the page header. */
const HEADER = 80;

const SPARK_LIFE = 1.5;
const VOTE_LIFE = 1.1;
const RIPPLE_LIFE = 1.6;
/** A seat this close to the front (sin of its angle) wears its label. */
const LABEL_FROM = 0.955;

interface Layout {
  cx: number;
  cy: number;
  R: number;
}

interface Point {
  x: number;
  y: number;
}

interface Mark extends Point {
  kind: "guest" | "open" | "fan";
  /** Seat index (inner orbit) or fan index (outer orbit). */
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

interface Flight {
  /** Fan index for a vote; unused for a spark. */
  fan: number;
  seat: number;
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
 * Where the orbit goes. Wide screens: centred in the free band right of the
 * longest line of copy, vertically between the header and the copy's foot.
 * Narrow screens: centred above the copy. Either way the fan ring, the widest
 * thing that must stay visible, fits on screen.
 */
function placeOrbit(canvas: HTMLCanvasElement, w: number, h: number): Layout {
  const base = Math.min(w, h);
  const cap = Math.min(base * 0.34, 300);
  const fitHeight = (room: number) => (room - 14) / (FAN_RING * TILT);
  const copy = canvas.parentElement?.querySelector<HTMLElement>("[data-hero-copy]");
  if (!copy) return { cx: w * 0.62, cy: h * 0.45, R: Math.min(cap, base * 0.28) };
  const frame = canvas.getBoundingClientRect();
  const box = copy.getBoundingClientRect();
  const top = box.top - frame.top;
  const bottom = box.bottom - frame.top;

  const left = textRight(copy) - frame.left + 48;
  const right = w - 32;
  if (w >= 880 && right - left >= 320) {
    const cy = Math.min(Math.max((HEADER + bottom) / 2, HEADER + 120), h - 120);
    const R = Math.min((right - left) / 2 / REACH, fitHeight(Math.min(cy - HEADER, h - 16 - cy)), cap);
    if (R >= 96) return { cx: (left + right) / 2, cy, R };
  }
  const room = top - 24 - HEADER;
  const R = Math.min((w - 32) / 2 / REACH, fitHeight(room / 2), cap);
  if (R >= 60) return { cx: w / 2, cy: HEADER + room / 2, R };
  // No free space at all (a short, narrow screen): small, behind the top of the hero.
  return { cx: w / 2, cy: Math.max(HEADER + 70, h * 0.28), R: Math.max(40, Math.min((w - 32) / 2 / REACH, 110)) };
}

/** A point on a quadratic arc from `a` to `b`, its midpoint pushed sideways by `bend`. */
function along(a: Point, b: Point, bend: number, e: number): Point {
  const mx = (a.x + b.x) / 2 - (b.y - a.y) * bend;
  const my = (a.y + b.y) / 2 + (b.x - a.x) * bend;
  return {
    x: (1 - e) * (1 - e) * a.x + 2 * (1 - e) * e * mx + e * e * b.x,
    y: (1 - e) * (1 - e) * a.y + 2 * (1 - e) * e * my + e * e * b.y,
  };
}

const smooth = (p: number) => p * p * (3 - 2 * p);

/** In over the first half of a flight, out over the second; 0 outside [0, 1]. */
const cometFade = (progress: number) => Math.sqrt(Math.max(0, Math.sin(Math.min(1, Math.max(0, progress)) * Math.PI)));

/** A comet: a glowing head on `rgb` with a tapering tail through the earlier points. */
function drawComet(ctx: CanvasRenderingContext2D, points: Point[], rgb: string, head: number, fade: number) {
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

export function HeroField({ guests, fans }: { guests: GuestFace[]; fans: FanFace[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const host = canvas.parentElement;

    let next = 0;
    /** Guest index per seat, or -1 for an open seat. */
    const seats = SEATS.map((kind) => (kind === "guest" && guests[next] ? next++ : -1));
    const people = seats.flatMap((g, i) => (g >= 0 ? [i] : []));
    const ring = fans.slice(0, FAN_SEATS);
    let guestSprites: Sprite[] = guests.map(() => null);
    let fanSprites: Sprite[] = ring.map(() => null);
    let family = canvasFamily(canvas);

    let layout: Layout | null = null;
    let target: Layout | null = null;
    let measuredAt = -Infinity;
    let sizeKey = "";
    const dust: Dust[] = [];
    const sparks: Flight[] = [];
    const votes: Flight[] = [];
    const ripples: number[] = [];
    const hits = SEATS.map(() => 0);
    let nextSpark = 2.4;
    let nextVote = 2.1;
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
            const count = Math.round(Math.min(200, Math.max(90, (w * h) / 7000)));
            for (let k = 0; k < count; k++) {
              dust.push({
                a: Math.random() * TAU,
                r: 0.35 + Math.random() * 2.1,
                sp: (0.015 + Math.random() * 0.04) * (Math.random() < 0.5 ? 1 : -1),
                size: 0.5 + Math.random() * 1.3,
                ph: Math.random() * TAU,
                al: 0.12 + Math.random() * 0.32,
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

        // Dust: a slow nebula around the system.
        for (const d of dust) {
          const a = d.a + t * d.sp;
          const rr = d.r * R * (1 + 0.03 * Math.sin(t * 0.5 + d.ph));
          ctx.fillStyle = `rgba(196, 186, 220, ${d.al * (0.65 + 0.35 * Math.sin(t * 1.2 + d.ph))})`;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.72, d.size, 0, TAU);
          ctx.fill();
        }

        // The halo ring, fading out toward its sides rather than meeting the screen edge.
        const haloFade = ctx.createRadialGradient(cx, cy, HALO_RING * R * tilt, cx, cy, HALO_RING * R);
        haloFade.addColorStop(0, "rgba(165, 148, 255, 0.16)");
        haloFade.addColorStop(1, "rgba(165, 148, 255, 0)");
        ctx.setLineDash([2, 9]);
        ctx.strokeStyle = haloFade;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, HALO_RING * R, HALO_RING * R * tilt, roll, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([]);

        // A pool of violet light on the orbital plane, under the show.
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(roll);
        ctx.scale(1, tilt);
        const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 1.15);
        pool.addColorStop(0, "rgba(124, 58, 237, 0.24)");
        pool.addColorStop(1, "rgba(124, 58, 237, 0)");
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.arc(0, 0, R * 1.15, 0, TAU);
        ctx.fill();
        ctx.restore();

        // Counters and spawns.
        pulse = Math.max(0, pulse - dt * 1.3);
        for (let i = 0; i < hits.length; i++) hits[i] = Math.max(0, hits[i] - dt * 1.4);
        const seatMarks: Mark[] = seats.map((g, i) => ({
          kind: g >= 0 ? "guest" : "open",
          i,
          ...at(t * 0.11 + (i / seats.length) * TAU, R),
        }));
        const fanMarks: Mark[] = ring.map((_, j) => ({
          kind: "fan",
          i: j,
          ...at(-t * 0.05 + (j / Math.max(1, ring.length)) * TAU + 0.2, FAN_RING * R),
        }));
        if (t >= nextVote && ring.length > 0 && people.length > 0) {
          votes.push({
            fan: Math.floor(Math.random() * ring.length),
            seat: people[Math.floor(Math.random() * people.length)],
            born: t,
            bend: (Math.random() - 0.5) * 0.7,
          });
          nextVote = t + 0.5 + Math.random() * 0.9;
        }
        if (t >= nextSpark) {
          const front = people.filter((i) => seatMarks[i].depth > 0.15);
          if (front.length > 0) {
            sparks.push({ fan: -1, seat: front[Math.floor(Math.random() * front.length)], born: t, bend: (Math.random() - 0.5) * 0.5 });
          }
          nextSpark = t + 1.8 + Math.random() * 1.6;
        }

        // Rings: back halves now, front halves after the show.
        const showR = Math.min(64, Math.max(30, R * 0.27));
        const ringsPass = (front: boolean) => {
          const [from, to] = front ? [0, Math.PI] : [Math.PI, TAU];
          const ellipse = (radius: number) => {
            ctx.beginPath();
            ctx.ellipse(cx, cy, radius, radius * tilt, roll, from, to);
            ctx.stroke();
          };
          ctx.lineWidth = 1;
          ctx.strokeStyle = `rgba(165, 148, 255, ${front ? 0.14 : 0.07})`;
          ellipse(INNER_RING * R);
          ctx.strokeStyle = `rgba(196, 181, 253, ${front ? 0.32 : 0.12})`;
          ellipse(R);
          ctx.setLineDash([1.5, 7]);
          ctx.strokeStyle = `rgba(94, 234, 212, ${front ? 0.3 : 0.12})`;
          ellipse(FAN_RING * R);
          ctx.setLineDash([]);

          // A light travelling the guest orbit, its tail fading behind it.
          const headA = t * 0.42;
          const steps = 16;
          for (let k = 0; k < steps; k++) {
            const a0 = headA - (k + 1) * 0.07;
            const a1 = headA - k * 0.07;
            const mid = ((((a0 + a1) / 2) % TAU) + TAU) % TAU;
            const inBack = mid > Math.PI;
            if (inBack === front) continue;
            ctx.strokeStyle = `rgba(237, 233, 254, ${(front ? 0.7 : 0.35) * (1 - k / steps)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.ellipse(cx, cy, R, R * tilt, roll, a0, a1);
            ctx.stroke();
          }

          for (const born of ripples) {
            // Never negative: a negative radius would make ellipse() throw.
            const p = Math.max(0, (t - born) / RIPPLE_LIFE);
            if (p >= 1) continue;
            ctx.strokeStyle = `rgba(196, 181, 253, ${0.45 * Math.pow(1 - p, 1.5)})`;
            ctx.lineWidth = 1.5;
            ellipse(showR * 1.25 + p * R * 1.35);
          }
        };

        const guestR = Math.max(14, base * 0.03);
        const fanR = Math.max(6.5, base * 0.014);
        const drawMark = (m: Mark) => {
          const near = (m.depth + 1) / 2;
          if (m.kind === "fan") {
            drawFan(ctx, {
              x: m.x,
              y: m.y,
              r: fanR * (0.72 + 0.28 * near),
              alpha: 0.35 + 0.6 * near,
              sprite: fanSprites[m.i] ?? null,
            });
            return;
          }
          const r = guestR * (0.74 + 0.26 * near);
          const alpha = 0.5 + 0.5 * near;
          if (m.kind === "open") {
            drawSeat(ctx, { x: m.x, y: m.y, r, alpha, t, family });
            return;
          }
          const hit = hits[m.i];
          if (hit > 0) {
            ctx.save();
            ctx.globalAlpha = alpha * hit;
            ctx.strokeStyle = "rgba(94, 234, 212, 0.9)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(m.x, m.y, r + 3 + (1 - hit) * 7, 0, TAU);
            ctx.stroke();
            ctx.restore();
          }
          const g = seats[m.i];
          drawPerson(ctx, { x: m.x, y: m.y, r, alpha, sprite: guestSprites[g], initials: guests[g].initials, family });
        };

        const marks = [...seatMarks, ...fanMarks].sort((p, q) => p.depth - q.depth);
        ringsPass(false);
        for (const m of marks) if (m.depth <= 0) drawMark(m);

        const show: Point = { x: cx, y: cy - showR * 0.25 + Math.sin(t * 0.9) * 2 };
        drawShowLive(ctx, {
          x: show.x,
          y: show.y,
          r: showR * (1 + 0.04 * pulse),
          family,
          fontSize: Math.min(14, Math.max(11, showR * 0.24)),
          t,
          pulse,
        });

        ringsPass(true);
        for (const m of marks) if (m.depth > 0) drawMark(m);

        // Votes: teal, from a fan to a guest, who glows on arrival.
        for (let k = votes.length - 1; k >= 0; k--) {
          const vote = votes[k];
          const progress = (t - vote.born) / VOTE_LIFE;
          if (progress >= 1) {
            hits[vote.seat] = 1;
            votes.splice(k, 1);
            continue;
          }
          const from = fanMarks[vote.fan];
          const to = seatMarks[vote.seat];
          const points = Array.from({ length: 7 }, (_, k2) => along(from, to, vote.bend, smooth(Math.max(0, progress - k2 * 0.025))));
          drawComet(ctx, points, "94, 234, 212", 2.6, cometFade(progress));
        }

        // Sparks: gold, from a guest at the front to your show.
        for (let k = sparks.length - 1; k >= 0; k--) {
          const spark = sparks[k];
          const progress = (t - spark.born) / SPARK_LIFE;
          if (progress >= 1) {
            pulse = 1;
            ripples.push(t);
            sparks.splice(k, 1);
            continue;
          }
          const from = seatMarks[spark.seat];
          const points = Array.from({ length: 11 }, (_, k2) => along(from, show, spark.bend, smooth(Math.max(0, progress - k2 * 0.03))));
          drawComet(ctx, points, "255, 204, 95", 4.2, cometFade(progress));
        }
        while (ripples.length > 0 && t - ripples[0] > RIPPLE_LIFE) ripples.shift();

        // The seat passing the front wears its name (an open seat says so).
        const lead = seatMarks.reduce((best, m) => (m.depth > best.depth ? m : best));
        if (lead.depth > LABEL_FROM) {
          const g = seats[lead.i];
          const label = g >= 0 ? guests[g].name : "Open seat";
          const alpha = Math.min(1, (lead.depth - LABEL_FROM) / 0.025);
          const r = guestR;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `500 12px ${family}`;
          const width = ctx.measureText(label).width + 22;
          const height = 24;
          const lx = lead.x - width / 2;
          const ly = lead.y + r + 9;
          ctx.fillStyle = "rgba(14, 11, 22, 0.86)";
          ctx.beginPath();
          ctx.roundRect(lx, ly, width, height, height / 2);
          ctx.fill();
          ctx.strokeStyle = g >= 0 ? "rgba(255, 204, 95, 0.4)" : "rgba(255, 204, 95, 0.22)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(lx + 0.5, ly + 0.5, width - 1, height - 1, height / 2);
          ctx.stroke();
          ctx.fillStyle = g >= 0 ? "#f6e9cc" : "#c9b98f";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, lead.x, ly + height / 2 + 0.5);
          ctx.restore();
        }
      },
      { maxDpr: 2, startAt: 4 },
    );

    let alive = true;
    // A photo that arrives on its retry lands in the current arrays (see loadSprites).
    const lateGuest = (i: number, image: HTMLImageElement) => {
      if (!alive) return;
      guestSprites[i] = image;
      field.redraw();
    };
    const lateFan = (i: number, image: HTMLImageElement) => {
      if (!alive) return;
      fanSprites[i] = image;
      field.redraw();
    };
    void Promise.all([
      loadSprites(guests.map((g) => g.image), lateGuest),
      loadSprites(ring.map((f) => f.image), lateFan),
    ]).then(([loadedGuests, loadedFans]) => {
      if (!alive) return;
      guestSprites = loadedGuests.map((sprite, i) => sprite ?? guestSprites[i]);
      fanSprites = loadedFans.map((sprite, i) => sprite ?? fanSprites[i]);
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
  }, [guests, fans]);

  return <canvas ref={ref} className={s.heroCanvas} aria-hidden="true" />;
}
