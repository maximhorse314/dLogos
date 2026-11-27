/**
 * The discourse-market field behind /links on desktop: the vision page's
 * five-node field (`prototypes/vision-2/components/fieldEngine.ts`), with
 * three changes for this page:
 *
 *  - Every node is lit from the start. The vision page reveals them one per
 *    scrolled step; here there is no story to scroll, just the market.
 *  - The orbs are not a cluster. Each one floats at its own anchor in the
 *    margins either side of the link card (`place`), drifting slowly, so none
 *    ever passes behind the card and every orb can be hovered.
 *  - A light palette, because /links follows the visitor's system theme. In
 *    the light palette the field TINTS the paper (subtracting each colour's
 *    complement) and draws with normal blending; the dark palette is the
 *    vision page's additive glow on a dark base.
 *
 * The maths of the field itself (wave sum, ripples, packets, tethers, the
 * turn-taking) is the vision page's, unchanged.
 */

import type { FieldNode, RGB } from "./roster";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  col: [number, number, number];
  s: number;
  /** 0..1 fade after (re)spawn. */
  a: number;
}

interface Ripple {
  x: number;
  y: number;
  t0: number;
  amp: number;
  c: RGB;
}

interface Packet {
  from: number;
  to: number;
  t0: number;
  dur: number;
  c: RGB;
  bow: number;
}

interface NodeState {
  x: number;
  y: number;
  speak: number;
  listen: number;
  c: RGB;
  i: number;
}

export interface FieldNodeSnapshot {
  i: number;
  x: number;
  y: number;
  on: number;
}

export type FieldPalette = "light" | "dark";

export interface FieldEngineOptions {
  /** Only each node's colour is read here; /links passes its full roster. */
  nodes: readonly Pick<FieldNode, "c">[];
  /** Where orb `i` sits at time `t` (seconds) on a W x H canvas. */
  place: (i: number, t: number, W: number, H: number) => { x: number; y: number };
  palette: FieldPalette;
  /** The canvas colour under the field, when the host page's backdrop is not /links' (`BASES`). */
  base?: RGB;
  /** Called after every draw with the orbs' positions, for the DOM layer. */
  onFrame?: (nodes: FieldNodeSnapshot[], dt: number, radius: number, width: number) => void;
  tempo?: number;
}

/** The page's desktop backdrop in each theme (links.module.css `--surface2`). */
const BASES: Record<FieldPalette, RGB> = { light: [240, 233, 224], dark: [29, 23, 48] };
const RIPPLE_SPEED = 165;

/** The low-res field buffer: 1/8 of the canvas in each axis. */
function fieldBufferSize(W: number, H: number): { fw: number; fh: number } {
  return { fw: Math.max(60, Math.round(W / 8)), fh: Math.max(40, Math.round(H / 8)) };
}

/** Particle count scales with area, bounded both ways. */
function particleBudget(W: number, H: number): number {
  return Math.round(Math.min(220, Math.max(70, (W * H) / 6000)));
}

export class FieldEngine {
  private ctx: CanvasRenderingContext2D;
  private buf: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private img!: ImageData;
  private W = 320;
  private H = 240;
  private fw = 60;
  private fh = 40;
  private parts: Particle[] = [];
  private ripples: Ripple[] = [];
  private packets: Packet[] = [];
  private t = 0;
  private turn = { who: 0, t0: 0, dur: 2.6, gap: false, beat: 0 };
  private raf = 0;
  private last = 0;
  private running = false;
  private hover: number | null = null;
  private palette: FieldPalette;
  private count: number;
  /** Smoothed speaking / listening per orb, so a turn change swells instead of jumping. */
  private speakSm: number[];
  private listenSm: number[];

  constructor(
    private canvas: HTMLCanvasElement,
    private opts: FieldEngineOptions,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    this.ctx = ctx;
    this.buf = document.createElement("canvas");
    const bctx = this.buf.getContext("2d");
    if (!bctx) throw new Error("2d context unavailable");
    this.bctx = bctx;
    this.palette = opts.palette;
    this.count = opts.nodes.length;
    this.speakSm = opts.nodes.map(() => 0);
    this.listenSm = opts.nodes.map(() => 0);
    this.resize();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const W = Math.max(320, r.width);
    const H = Math.max(240, r.height);
    if (W === this.W && H === this.H && this.img) return;
    this.W = W;
    this.H = H;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { fw, fh } = fieldBufferSize(this.W, this.H);
    this.fw = fw;
    this.fh = fh;
    this.buf.width = fw;
    this.buf.height = fh;
    this.img = this.bctx.createImageData(fw, fh);
    for (let i = 3; i < this.img.data.length; i += 4) this.img.data[i] = 255;
    const n = particleBudget(this.W, this.H);
    while (this.parts.length < n) this.parts.push(this.spawn(true));
    this.parts.length = n;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.tick(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  destroy(): void {
    this.stop();
  }

  /** The hovered orb speaks louder and pulls the field toward it. */
  setHover(i: number | null): void {
    this.hover = i;
  }

  setPalette(p: FieldPalette): void {
    this.palette = p;
    for (const part of this.parts) part.col = this.particleBase();
  }

  /** One settled frame, for prefers-reduced-motion. */
  renderStatic(): void {
    for (let k = 0; k < 120; k++) this.step(1 / 60);
    this.drawOnce();
  }

  /** Draw the current state without stepping time. */
  drawOnce(): void {
    this.emit(this.nodes(), 0);
  }

  private tick(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.step(dt);
    this.emit(this.nodes(), dt);
  }

  private emit(ns: NodeState[], dt: number): void {
    this.draw(ns);
    this.opts.onFrame?.(
      ns.map((n) => ({ i: n.i, x: n.x, y: n.y, on: 1 })),
      dt,
      Math.min(this.W, this.H) * 0.034,
      this.W,
    );
  }

  private particleBase(): [number, number, number] {
    return this.palette === "light" ? [130, 118, 150] : [180, 170, 200];
  }

  /** Particles start (and respawn) around an orb, not across the whole canvas. */
  private spawn(initial: boolean): Particle {
    const ns = this.nodes();
    const n = ns[Math.floor(Math.random() * ns.length)];
    const a = Math.random() * Math.PI * 2;
    const rr = initial ? 30 + Math.random() * 220 : 120 + Math.random() * 140;
    return {
      x: n.x + Math.cos(a) * rr,
      y: n.y + Math.sin(a) * rr,
      vx: 0,
      vy: 0,
      col: this.particleBase(),
      s: 0.6 + Math.random() * 1.4,
      a: initial ? 1 : 0,
    };
  }

  private nodes(): NodeState[] {
    const tempo = this.opts.tempo ?? 1;
    const out: NodeState[] = [];
    for (let i = 0; i < this.count; i++) {
      const p = this.opts.place(i, this.t * tempo, this.W, this.H);
      out.push({ x: p.x, y: p.y, speak: this.speakSm[i] ?? 0, listen: this.listenSm[i] ?? 0, c: this.opts.nodes[i].c, i });
    }
    return out;
  }

  private step(dt: number): void {
    this.t += dt;
    const { t } = this;
    const tempo = this.opts.tempo ?? 1;
    const turn = this.turn;
    const age = t - turn.t0;
    {
      const env = turn.gap ? 0 : Math.sin(Math.min(1, age / turn.dur) * Math.PI);
      const k = 1 - Math.exp(-dt * 6);
      for (let i = 0; i < this.count; i++) {
        const speaking = turn.who === i;
        const speakT = Math.max(speaking ? env : 0, this.hover === i ? 0.85 : 0);
        const listenT = speaking ? 0 : env;
        this.speakSm[i] += (speakT - this.speakSm[i]) * k;
        this.listenSm[i] += (listenT - this.listenSm[i]) * k;
      }
    }
    const ns = this.nodes();

    if (!turn.gap && age > turn.dur) {
      turn.gap = true;
      turn.t0 = t;
      turn.dur = 0.4 + Math.random() * 0.5;
    } else if (turn.gap && age > turn.dur) {
      turn.gap = false;
      turn.t0 = t;
      turn.beat = 0;
      turn.dur = (1.9 + Math.random() * 1.6) / tempo;
      const pool = ns.filter((n) => n.i !== turn.who);
      turn.who = pool[Math.floor(Math.random() * pool.length)].i;
      if (Math.random() < 0.85) {
        const from = ns[Math.floor(Math.random() * ns.length)];
        const others = ns.filter((n) => n.i !== from.i);
        const to = others[Math.floor(Math.random() * others.length)];
        this.packets.push({
          from: from.i,
          to: to.i,
          t0: t,
          dur: 1.5 + Math.random() * 0.9,
          c: from.c,
          bow: (Math.random() < 0.5 ? -1 : 1) * (0.16 + Math.random() * 0.2),
        });
      }
    }
    if (!turn.gap) {
      const beats = Math.floor(age / (turn.dur / 3));
      if (beats > turn.beat) {
        turn.beat = beats;
        const n = ns[turn.who];
        this.ripples.push({ x: n.x, y: n.y, t0: t, amp: 0.7 + Math.random() * 0.45, c: n.c });
        if (this.ripples.length > 14) this.ripples.shift();
      }
    }
    this.ripples = this.ripples.filter((r) => t - r.t0 < 7);

    // Value packets arriving push a ripple out of the receiver.
    this.packets = this.packets.filter((p) => {
      const u = (t - p.t0) / p.dur;
      if (u >= 1) {
        const n = ns[p.to];
        this.ripples.push({ x: n.x, y: n.y, t0: t, amp: 0.55, c: p.c });
        return false;
      }
      return true;
    });

    for (const p of this.parts) {
      let fx = 0;
      let fy = 0;
      let nd = 1e9;
      let nc: RGB | null = null;
      for (const n of ns) {
        const dx = n.x - p.x;
        const dy = n.y - p.y;
        const d2 = dx * dx + dy * dy + 900;
        const d = Math.sqrt(d2);
        const g = (8200 * (1 + 0.7 * n.speak)) / d2;
        fx += (dx / d) * g;
        fy += (dy / d) * g;
        const sw = 4600 / d2;
        const dir = n.i % 2 ? -1 : 1;
        fx += (-dy / d) * sw * dir;
        fy += (dx / d) * sw * dir;
        if (d < nd) {
          nd = d;
          nc = n.c;
        }
      }
      for (const r of this.ripples) {
        const rad = (t - r.t0) * RIPPLE_SPEED;
        const dx = p.x - r.x;
        const dy = p.y - r.y;
        const d = Math.hypot(dx, dy) + 1e-3;
        const off = d - rad;
        if (Math.abs(off) < 46) {
          const k = (1 - Math.abs(off) / 46) * r.amp * 66 * Math.exp(-(t - r.t0) * 0.6);
          fx += (dx / d) * k;
          fy += (dy / d) * k;
        }
      }
      p.vx = (p.vx + fx * dt) * 0.985;
      p.vy = (p.vy + fy * dt) * 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.a = Math.min(1, p.a + dt / 0.6);
      if (nc) {
        const m = Math.min(1, dt * (0.5 + 2.2 / (1 + nd / 90)));
        p.col[0] += (nc[0] - p.col[0]) * m;
        p.col[1] += (nc[1] - p.col[1]) * m;
        p.col[2] += (nc[2] - p.col[2]) * m;
      }
      if (p.x < -60 || p.x > this.W + 60 || p.y < -60 || p.y > this.H + 60) {
        const fresh = this.spawn(false);
        p.x = fresh.x;
        p.y = fresh.y;
        p.vx = 0;
        p.vy = 0;
        p.a = 0;
      }
    }
  }

  private draw(ns: NodeState[]): void {
    const { ctx, W, H, fw, fh, t } = this;
    const light = this.palette === "light";
    const BASE = this.opts.base ?? BASES[this.palette];
    const tempo = this.opts.tempo ?? 1;
    const d = this.img.data;
    const sxs = W / fw;
    const sys = H / fh;
    const rip = this.ripples;
    const nr = rip.length;
    const na = ns.length;
    const amps = ns.map((n) => 0.9 + 0.34 * n.speak);
    // Hold total field energy steady across the five lit nodes.
    const gain = Math.max(0.55, 3 / (1 + na));

    for (let y = 0; y < fh; y++) {
      const py = (y + 0.5) * sys;
      for (let x = 0; x < fw; x++) {
        const px = (x + 0.5) * sxs;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        // Sum of weights, so the light palette can tint by each colour's complement.
        let sw = 0;
        let u = 0;
        for (let i = 0; i < na; i++) {
          const n = ns[i];
          const dx = px - n.x;
          const dy = py - n.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const fall = Math.exp(-dist / 230);
          if (fall < 0.012) continue;
          const w = Math.sin(dist * 0.05 - t * 2.1 * tempo + n.i * 1.9);
          const g = fall * amps[i] * (0.1 + 0.58 * (0.5 + 0.5 * w));
          u += fall * w;
          rr += n.c[0] * g;
          gg += n.c[1] * g;
          bb += n.c[2] * g;
          sw += g;
        }
        let white = 0;
        for (let k = 0; k < nr; k++) {
          const r = rip[k];
          const age = t - r.t0;
          const rad = age * RIPPLE_SPEED;
          const dx = px - r.x;
          const dy = py - r.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const off = dist - rad;
          if (off > -150 && off < 150) {
            const e = Math.exp((-off * off) / 4200) * Math.exp(-age * 0.42) * r.amp;
            u += e * Math.sin(off * 0.055) * 1.2;
            rr += r.c[0] * e * 0.42;
            gg += r.c[1] * e * 0.42;
            bb += r.c[2] * e * 0.42;
            sw += e * 0.42;
            white += e;
          }
        }
        const boost = gain * (0.72 + 0.5 * (0.5 + 0.5 * (u / (1 + Math.abs(u)))));
        const o = (y * fw + x) * 4;
        if (light) {
          // Paper minus each colour's complement: a gold aura yellows the paper
          // rather than brightening it (which would clip to white).
          d[o] = Math.max(0, BASE[0] - (255 * sw - rr) * boost * 0.9 - white * 6);
          d[o + 1] = Math.max(0, BASE[1] - (255 * sw - gg) * boost * 0.9 - white * 6);
          d[o + 2] = Math.max(0, BASE[2] - (255 * sw - bb) * boost * 0.9 - white * 4);
        } else {
          d[o] = Math.min(255, BASE[0] + (rr + white * 30) * boost);
          d[o + 1] = Math.min(255, BASE[1] + (gg + white * 34) * boost);
          d[o + 2] = Math.min(255, BASE[2] + (bb + white * 42) * boost);
        }
      }
    }
    this.bctx.putImageData(this.img, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgb(${BASE[0]},${BASE[1]},${BASE[2]})`;
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.buf, 0, 0, W, H);
    // Additive glow reads on dark; on paper it would wash out to white.
    ctx.globalCompositeOperation = light ? "source-over" : "lighter";

    // Relational tethers between every pair.
    for (let i = 0; i < na; i++) {
      for (let j = i + 1; j < na; j++) {
        const a = ns[i];
        const b = ns[j];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const nx = -(b.y - a.y);
        const ny = b.x - a.x;
        const nl = Math.hypot(nx, ny) || 1;
        const bow = 46 * Math.sin(t * 0.5 + i * 1.3 + j) + 26 * (a.speak - b.speak);
        const alpha = 0.045 + 0.055 * (a.speak + b.speak);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx + (nx / nl) * bow, my + (ny / nl) * bow, b.x, b.y);
        ctx.strokeStyle = light ? `rgba(52,34,73,${alpha * 1.6})` : `rgba(210,200,235,${alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Value packets in transit.
    for (const p of this.packets) {
      const a = ns[p.from];
      const b = ns[p.to];
      const u = Math.max(0, Math.min(1, (this.t - p.t0) / p.dur));
      const mx = (a.x + b.x) / 2 + -(b.y - a.y) * p.bow;
      const my = (a.y + b.y) / 2 + (b.x - a.x) * p.bow;
      for (let k = 0; k < 5; k++) {
        const uu = Math.max(0, u - k * 0.045);
        const iv = 1 - uu;
        const x = iv * iv * a.x + 2 * iv * uu * mx + uu * uu * b.x;
        const y = iv * iv * a.y + 2 * iv * uu * my + uu * uu * b.y;
        const fade = (1 - k / 5) * Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.9);
        ctx.beginPath();
        ctx.arc(x, y, 2.6 - k * 0.4, 0, 6.2832);
        ctx.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${(light ? 0.85 : 0.5) * fade})`;
        ctx.fill();
      }
    }

    for (const r of rip) {
      const age = t - r.t0;
      const rad = age * RIPPLE_SPEED;
      const al = Math.exp(-age * 0.55) * r.amp * (light ? 0.42 : 0.28);
      if (al < 0.004) continue;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, 6.2832);
      ctx.strokeStyle = `rgba(${r.c[0]},${r.c[1]},${r.c[2]},${al})`;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    for (const p of this.parts) {
      const sp = Math.min(1, Math.hypot(p.vx, p.vy) / 260);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s * (1 + sp), 0, 6.2832);
      ctx.fillStyle = `rgba(${p.col[0] | 0},${p.col[1] | 0},${p.col[2] | 0},${(0.26 + 0.48 * sp) * p.a})`;
      ctx.fill();
    }

    for (const n of ns) {
      const c = n.c;
      const pulse = 1 + 0.32 * n.speak + 0.12 * Math.sin(t * (1.8 + n.i * 0.2) + n.i);
      const R = Math.min(W, H) * 0.034 * pulse;
      const g1 = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, R * 4.2);
      g1.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${0.32 + 0.24 * n.speak})`);
      g1.addColorStop(0.25, `rgba(${c[0]},${c[1]},${c[2]},0.07)`);
      // Fade to the same colour, not to black: on paper a black stop greys the halo.
      g1.addColorStop(1, light ? `rgba(${c[0]},${c[1]},${c[2]},0)` : "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, R * 4.2, 0, 6.2832);
      ctx.fill();
      const g2 = ctx.createRadialGradient(n.x - R * 0.25, n.y - R * 0.25, 0, n.x, n.y, R);
      g2.addColorStop(0, "rgba(255,255,255,0.92)");
      g2.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},0.85)`);
      g2.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},${light ? 0.55 : 0.04})`);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, R, 0, 6.2832);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(n.x, n.y, R * (1.9 + 0.5 * n.listen), 0, 6.2832);
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.09 + 0.26 * n.listen) * (light ? 1.6 : 1)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }
}
