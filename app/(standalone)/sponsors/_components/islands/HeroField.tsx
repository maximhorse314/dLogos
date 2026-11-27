"use client";

import { useEffect, useRef } from "react";
import { TAU, canvasFamily, runField, type Size } from "./fieldKit";
import s from "../sponsors.module.css";

/**
 * The hero's field: the four parts of a nomination (the guest, the show, the
 * fans and the episode) orbiting together, with the sponsor wired to every
 * one of them. From the design, which drew the same five nodes; its fifth,
 * the beneficiary, became the episode, because that is what a sponsor backs.
 *
 * Decorative and image-free: no request leaves the page for it. The loop
 * pauses off screen and in a hidden tab, and reduced motion gets one still
 * frame (fieldKit.ts).
 *
 * Wide screens put the field to the right of the headline. Below 960px the
 * copy moves down and leaves the field its own band at the top of the hero:
 * the stylesheet sets that band (`--hero-top`, `--hero-stage`) and the field
 * centres itself in it, so the two can never overlap.
 */

type RGB = readonly [number, number, number];

interface FieldNode {
  label: string;
  color: RGB;
  /** Size relative to the others; the sponsor is larger. */
  k: number;
  sponsor?: boolean;
}

const NODES: FieldNode[] = [
  { label: "Guest", color: [255, 204, 95], k: 1 },
  { label: "Show", color: [130, 107, 255], k: 1 },
  { label: "Fans", color: [94, 234, 212], k: 1 },
  { label: "Episode", color: [71, 160, 255], k: 1 },
  { label: "Your brand", color: [255, 138, 107], k: 1.55, sponsor: true },
];

interface Mote {
  a: number;
  r: number;
  sp: number;
  s: number;
  ph: number;
  al: number;
}

const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

/** A small seeded generator, so the dust is the same field on every visit (and in tests). */
function seeded(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (x * 1664525 + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

export function HeroField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;

    let family = canvasFamily(canvas);
    let dust: Mote[] = [];
    let dustFor = "";
    let band = { top: 0, stage: 0 };
    let bandFor = "";

    /** The band the stylesheet gives the field on narrow screens, read once per size. */
    const readBand = ({ w, h }: Size) => {
      const key = `${Math.round(w)}x${Math.round(h)}`;
      if (key === bandFor) return band;
      bandFor = key;
      const style = getComputedStyle(canvas);
      band = {
        top: parseFloat(style.getPropertyValue("--hero-top")) || 0,
        stage: parseFloat(style.getPropertyValue("--hero-stage")) || 0,
      };
      return band;
    };

    const center = (size: Size) => {
      // Right of the headline; further right on a narrower desktop, where the copy takes more of the width.
      if (size.w >= 960) return { cx: size.w * (size.w < 1280 ? 0.72 : 0.66), cy: size.h * 0.46, base: Math.min(size.w, size.h) };
      const { top, stage } = readBand(size);
      if (!stage) return { cx: size.w / 2, cy: size.h * 0.34, base: Math.min(size.w, size.h) };
      return { cx: size.w / 2, cy: top + stage / 2, base: Math.min(size.w, stage * 1.25) };
    };

    /** The dust for this size: as many motes as the area holds, the same field for the same size. */
    const ensureDust = (size: Size) => {
      const { w, h } = size;
      const key = `${Math.round(w)}x${Math.round(h)}`;
      if (key === dustFor) return;
      dustFor = key;
      const rand = seeded(7);
      const n = Math.round(Math.min(220, Math.max(80, (w * h) / 6000)));
      const { base } = center(size);
      dust = Array.from({ length: n }, () => ({
        a: rand() * TAU,
        r: (0.18 + rand() * 0.42) * base,
        sp: (0.02 + rand() * 0.05) * (rand() < 0.5 ? 1 : -1),
        s: 0.6 + rand() * 1.4,
        ph: rand() * TAU,
        al: 0.18 + rand() * 0.35,
      }));
    };

    const positions = (t: number, size: Size) => {
      const { cx, cy, base } = center(size);
      const R = base * (0.19 + 0.012 * Math.sin(t * 0.27));
      const rot = t * 0.05;
      const spin = t * 0.17 + 0.45 * Math.sin(t * 0.11);
      return NODES.map((node, i) => {
        const g = spin + (i / NODES.length) * TAU;
        const kx = Math.cos(g) * R * 1.25;
        const ky = Math.sin(g) * R * 0.74;
        return {
          node,
          i,
          x: cx + kx * Math.cos(rot) - ky * Math.sin(rot),
          y: cy + kx * Math.sin(rot) + ky * Math.cos(rot),
        };
      });
    };

    const draw = (ctx: CanvasRenderingContext2D, t: number, size: Size) => {
      const { w, h } = size;
      ctx.clearRect(0, 0, w, h);
      ensureDust(size);
      const { cx, cy, base } = center(size);

      for (const d of dust) {
        const a = d.a + t * d.sp;
        const r = d.r * (1 + 0.04 * Math.sin(t * 0.6 + d.ph));
        ctx.fillStyle = `rgba(180,170,200,${d.al * (0.7 + 0.3 * Math.sin(t * 1.3 + d.ph))})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r * 0.78, d.s, 0, TAU);
        ctx.fill();
      }

      const points = positions(t, size);
      const sponsor = points.find((p) => p.node.sponsor) ?? points[points.length - 1];

      // The sponsor's wires, each with a spark running along it.
      for (const p of points) {
        if (p === sponsor) continue;
        const grad = ctx.createLinearGradient(sponsor.x, sponsor.y, p.x, p.y);
        grad.addColorStop(0, rgba(sponsor.node.color, 0.34));
        grad.addColorStop(1, rgba(p.node.color, 0.16));
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sponsor.x, sponsor.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        const u = (t * 0.22 + p.i * 0.23) % 1;
        ctx.fillStyle = rgba(sponsor.node.color, 0.9 * Math.sin(u * Math.PI));
        ctx.beginPath();
        ctx.arc(sponsor.x + (p.x - sponsor.x) * u, sponsor.y + (p.y - sponsor.y) * u, 2.2, 0, TAU);
        ctx.fill();
      }

      const rad = base * 0.034;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (const p of points) {
        const isSponsor = !!p.node.sponsor;
        const r = rad * p.node.k * (1 + 0.04 * Math.sin(t * 1.1 + p.i));
        const glow = ctx.createRadialGradient(p.x, p.y, r * 0.4, p.x, p.y, r * 3.4);
        glow.addColorStop(0, rgba(p.node.color, isSponsor ? 0.5 : 0.32));
        glow.addColorStop(1, rgba(p.node.color, 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r * 3.4, 0, TAU);
        ctx.fill();

        ctx.fillStyle = rgba(p.node.color, 0.92);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#0e0b16";
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, r - 2.5), 0, TAU);
        ctx.fill();
        ctx.fillStyle = rgba(p.node.color, isSponsor ? 0.28 : 0.14);
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1, r - 2.5), 0, TAU);
        ctx.fill();

        ctx.font = `${isSponsor ? 500 : 400} ${isSponsor ? 14 : 13}px ${family}`;
        ctx.fillStyle = isSponsor ? "#fff5dd" : "rgba(241,236,247,.78)";
        ctx.fillText(p.node.label, p.x, p.y + r + 8);
      }
    };

    const field = runField(canvas, draw, { maxDpr: 1.5, startAt: 3.2 });
    // The display face swaps in after first paint; the still frame (reduced motion) is redrawn with it.
    void document.fonts?.ready.then(() => {
      family = canvasFamily(canvas);
      field.redraw();
    });
    return () => field.stop();
  }, []);

  return <canvas ref={ref} className={s.heroCanvas} aria-hidden="true" />;
}
