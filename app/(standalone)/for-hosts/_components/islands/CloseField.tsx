"use client";

import { useEffect, useRef } from "react";
import type { FanFace, GuestFace } from "../../_lib/types";
import { TAU, canvasFamily, drawFan, drawPerson, drawShowLive, hexPath, loadSprites, runField, whenNear, type Sprite } from "./fieldKit";
import s from "../shows.module.css";

/**
 * The closing field: fans spiral in toward your show, guests orbit it, reach
 * ripples outward, and questions fans actually filed surface as bubbles.
 * The hexagons carry real fans' photos (public voters whose photos still
 * load); the questions are shown without a face, so nobody appears to have
 * asked something they did not.
 */

interface Particle {
  a: number;
  r0: number;
  life: number;
  born: number;
  spin: number;
  size: number;
  /** Index into the fan photos, or -1 for a plain hexagon. */
  face: number;
}

interface Bubble {
  text: string;
  w: number;
  top: boolean;
  born: number;
  x: number;
  y: number;
}

const PARTICLES = 48;
const ORBIT_GUESTS = 5;
const BUBBLE_LIFE = 5;

export function CloseField({ fans, guests, asks }: { fans: FanFace[]; guests: GuestFace[]; asks: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;

    const orbit = guests.slice(0, ORBIT_GUESTS);
    let fanSprites: Sprite[] = fans.map(() => null);
    let guestSprites: Sprite[] = orbit.map(() => null);
    let family = canvasFamily(canvas);

    // Three in five particles carry a face when there are faces to carry.
    const respawn = (p: Particle, t: number, initial: boolean, k: number) => {
      const withFace = fans.length > 0 && k % 5 < 3;
      p.a = Math.random() * TAU;
      p.r0 = 0.55 + Math.random() * 0.3;
      p.life = 5 + Math.random() * 4;
      p.born = t - (initial ? Math.random() * p.life : 0);
      p.spin = 0.18 + Math.random() * 0.3;
      p.face = withFace ? Math.floor(Math.random() * fans.length) : -1;
      p.size = withFace ? 12 + Math.random() * 5 : 4.5 + Math.random() * 4;
    };
    const particles: Particle[] = Array.from({ length: PARTICLES }, (_, k) => {
      const p = { a: 0, r0: 0, life: 0, born: 0, spin: 0, size: 0, face: -1 };
      respawn(p, 0, true, k);
      return p;
    });

    let bubbles: Bubble[] = [];
    let nextBubble = 3.6;
    let askIndex = 0;

    const field = runField(
      canvas,
      (ctx, t, { w, h }) => {
        ctx.clearRect(0, 0, w, h);
        const cx = w / 2;
        const cy = h * 0.46;
        const base = Math.min(w, h);

        for (let k = 0; k < 3; k++) {
          const p = (t * 0.12 + k / 3) % 1;
          ctx.strokeStyle = `rgba(165, 148, 255, ${0.22 * (1 - p)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(cx, cy, base * (0.12 + p * 0.5), base * (0.12 + p * 0.5) * 0.7, 0, 0, TAU);
          ctx.stroke();
        }

        particles.forEach((f, k) => {
          let p = (t - f.born) / f.life;
          if (p >= 1) {
            respawn(f, t, false, k);
            p = 0;
          }
          const e = p * p * (3 - 2 * p);
          const r = base * (f.r0 * (1 - e) + 0.1 * e);
          const a = f.a + e * f.spin * TAU;
          drawFan(ctx, {
            x: cx + Math.cos(a) * r * 1.2,
            y: cy + Math.sin(a) * r * 0.8,
            r: f.size * (1 - 0.35 * e),
            alpha: (f.face >= 0 ? 0.95 : 0.85) * Math.sin(p * Math.PI),
            sprite: f.face >= 0 ? fanSprites[f.face] ?? null : null,
          });
        });

        if (asks.length > 0 && t >= nextBubble && bubbles.length < 2) {
          const text = asks[askIndex++ % asks.length];
          ctx.font = `400 13px ${family}`;
          const bw = ctx.measureText(text).width + 40;
          // A question wider than the panel would be cut off; it waits for a wider screen.
          if (bw <= w - 28) {
            const top = bubbles.length ? !bubbles[0].top : Math.random() < 0.5;
            bubbles.push({
              text,
              w: bw,
              top,
              born: t,
              x: 14 + Math.random() * Math.max(0, w - bw - 28),
              y: top ? h * (0.07 + Math.random() * 0.12) : h * (0.68 + Math.random() * 0.05),
            });
          }
          nextBubble = t + 2.4 + Math.random() * 1.8;
        }
        bubbles = bubbles.filter((b) => t - b.born < BUBBLE_LIFE);
        for (const b of bubbles) {
          const p = (t - b.born) / BUBBLE_LIFE;
          const al = Math.min(1, p / 0.15, (1 - p) / 0.2);
          const y = b.y - p * 14;
          const bh = 32;
          ctx.fillStyle = `rgba(18, 16, 28, ${0.92 * al})`;
          ctx.beginPath();
          ctx.roundRect(b.x, y, b.w, bh, 16);
          ctx.fill();
          ctx.strokeStyle = `rgba(94, 234, 212, ${0.45 * al})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(b.x + 0.5, y + 0.5, b.w - 1, bh - 1, 16);
          ctx.stroke();
          hexPath(ctx, b.x + 16, y + bh / 2, 5);
          ctx.fillStyle = `rgba(94, 234, 212, ${al})`;
          ctx.fill();
          ctx.font = `400 13px ${family}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.fillStyle = `rgba(230, 223, 240, ${al})`;
          ctx.fillText(b.text, b.x + 28, y + bh / 2 + 1);
        }

        const R = base * 0.28;
        const tilt = 0.6;
        ctx.strokeStyle = "rgba(255, 204, 95, 0.14)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, R, R * tilt, 0, 0, TAU);
        ctx.stroke();

        const placed = orbit
          .map((guest, i) => {
            const a = t * 0.2 + (i / orbit.length) * TAU;
            return { guest, i, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R * tilt, d: Math.sin(a) };
          })
          .sort((p, q) => p.d - q.d);
        const showR = Math.max(base * 0.085, 34);
        const drawCentre = () =>
          drawShowLive(ctx, { x: cx, y: cy, r: showR, family, fontSize: Math.min(13, Math.max(11, showR * 0.22)), t });

        let centreDrawn = false;
        for (const p of placed) {
          if (!centreDrawn && p.d > 0) {
            drawCentre();
            centreDrawn = true;
          }
          const near = (p.d + 1) / 2;
          drawPerson(ctx, {
            x: p.x,
            y: p.y,
            r: Math.max(12, base * 0.034) * (0.8 + 0.2 * near),
            alpha: 0.55 + 0.45 * near,
            sprite: guestSprites[p.i],
            initials: p.guest.initials,
            family,
          });
        }
        if (!centreDrawn) drawCentre();
      },
      { maxDpr: 2, startAt: 3 },
    );

    let alive = true;
    // Photos arrive when the field nears the screen (see whenNear).
    const stopNear = whenNear(canvas, () => {
      const lateFan = (i: number, image: HTMLImageElement) => {
        if (!alive) return;
        fanSprites[i] = image;
        field.redraw();
      };
      const lateGuest = (i: number, image: HTMLImageElement) => {
        if (!alive) return;
        guestSprites[i] = image;
        field.redraw();
      };
      void Promise.all([
        loadSprites(fans.map((f) => f.image), lateFan),
        loadSprites(orbit.map((g) => g.image), lateGuest),
      ]).then(([f, g]) => {
        if (!alive) return;
        fanSprites = f.map((sprite, i) => sprite ?? fanSprites[i]);
        guestSprites = g.map((sprite, i) => sprite ?? guestSprites[i]);
        field.redraw();
      });
    });
    void document.fonts?.ready.then(() => {
      if (!alive) return;
      family = canvasFamily(canvas);
      field.redraw();
    });

    return () => {
      alive = false;
      stopNear();
      field.stop();
    };
  }, [fans, guests, asks]);

  return <canvas ref={ref} className={s.fieldCanvas} aria-hidden="true" />;
}
