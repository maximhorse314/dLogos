/**
 * The five-node dialogue field, ported from the Claude Design export
 * ("Yin Yang Dialogue Animation", 2026-09-01) into a plain class the React
 * component drives. What changed in the port, and why:
 *
 *  - Colours are the brand map (fieldLogic.FIELD_NODES), not the export's
 *    amber/blue/yellow. The base canvas is the app's dark paper.
 *  - Node reveal is a smoothed approach toward the scroll target, so a node
 *    swells in over ~300ms instead of tracking the scrollbar frame for frame.
 *  - Respawned particles fade in over 0.6s instead of teleporting.
 *  - The export's 100ms setInterval fallback (which kept stepping in a hidden
 *    tab) is gone: a hidden tab should not animate, and the dt clamp already
 *    handles the jump when rAF resumes.
 *  - start()/stop() exist so the component can pause the loop off-screen.
 *  - renderStatic() draws one settled frame with every node lit, for
 *    prefers-reduced-motion.
 *  - Turn changes are smoothed: the export flipped an orb's lean, glow and
 *    listen ring the instant the speaker changed (a visible 20% radius jump);
 *    here each of those approaches its target over ~250ms.
 *  - Above the fold only the aura shows: orb bodies, tethers, packets and the
 *    turn ripples scale with fieldLogic.orbAlpha, which fades the two founding
 *    orbs in as the "two nodes" step arrives.
 *  - No per-pixel random dither (it read as shimmer at 60fps), device pixel
 *    ratio capped at 1.5, ripples capped at 14, and a no-op resize is skipped
 *    so a phone's URL bar cannot clear the canvas mid-scroll.
 *
 * The maths of the field itself (wave sum, ripples, packets, tethers, the
 * turn-taking) is the export's, kept because it is the part worth keeping.
 */

import { FIELD_NODES, fieldBufferSize, focusAt, orbAlpha, particleBudget, reveal, type RGB } from "./fieldLogic";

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
  on: number;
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

export interface FieldEngineOptions {
  /** Scroll progress in viewport heights; see fieldLogic.nodeOn. */
  progress: () => number;
  onCaption?: (label: string) => void;
  /** Called after every draw with the orbs' positions, for the DOM layer. */
  onFrame?: (nodes: FieldNodeSnapshot[], dt: number, radius: number, width: number) => void;
  tempo?: number;
  waveIntensity?: number;
}

const BASE: RGB = [14, 11, 22];
const RIPPLE_SPEED = 165;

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
  private on: number[] = [1, 1, 0, 0, 0];
  /** Orb visibility 0..1 (fieldLogic.orbAlpha), smoothed. The aura ignores it. */
  private orb = 0;
  /** Per-orb focus (fieldLogic.focusAt), smoothed: the step's subject at 1, the rest dimmed. */
  private focus = [1, 1, 1, 1, 1];
  private turn = { who: 0, t0: 0, dur: 2.6, gap: false, beat: 0 };
  private raf = 0;
  private last = 0;
  private running = false;
  private captionShown = "";
  private hover: number | null = null;
  /**
   * Speaking / listening / lean are targets that flip the instant a turn
   * changes; these are the smoothed values the orbs actually wear, so a turn
   * change is a swell, not a jump.
   */
  private speakSm = [0, 0, 0, 0, 0];
  private listenSm = [0, 0, 0, 0, 0];
  private leanSm = [1, 1, 1, 1, 1];

  constructor(private canvas: HTMLCanvasElement, private opts: FieldEngineOptions) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context unavailable");
    this.ctx = ctx;
    this.buf = document.createElement("canvas");
    const bctx = this.buf.getContext("2d");
    if (!bctx) throw new Error("2d context unavailable");
    this.bctx = bctx;
    this.resize();
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    const W = Math.max(320, r.width);
    const H = Math.max(240, r.height);
    // A phone's URL bar changes the viewport height on every scroll; a resize
    // that changes nothing must not clear and rebuild the canvas mid-frame.
    if (W === this.W && H === this.H && this.img) return;
    this.W = W;
    this.H = H;
    // The field is a blurred low-res buffer upscaled; 1.5x is indistinguishable
    // from 2x and the upscale draw is the frame's biggest cost.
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

  /** One settled frame, every node lit. For prefers-reduced-motion. */
  renderStatic(): void {
    this.on = [1, 1, 1, 1, 1];
    this.orb = 1;
    this.focus = [1, 1, 1, 1, 1];
    for (let k = 0; k < 120; k++) this.step(1 / 60, true);
    this.drawOnce();
  }

  /** Draw the current state without stepping time. */
  drawOnce(): void {
    this.emit(this.nodes(), 0);
  }

  private tick(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.step(dt, false);
    this.emit(this.nodes(), dt);
  }

  private emit(ns: NodeState[], dt: number): void {
    this.draw(ns);
    this.opts.onFrame?.(
      ns.map((n) => ({ i: n.i, x: n.x, y: n.y, on: n.on * this.orb })),
      dt,
      Math.min(this.W, this.H) * 0.034,
      this.W
    );
  }

  /**
   * Where the orbs cluster. Wide screens keep the copy column on the left, so
   * the cluster sits right of centre; a phone stacks copy under the cluster.
   */
  private center(): { cx: number; cy: number } {
    const wide = this.W >= 960;
    return { cx: wide ? this.W * 0.66 : this.W / 2, cy: wide ? this.H * 0.5 : this.H * 0.4 };
  }

  private spawn(initial: boolean): Particle {
    const a = Math.random() * Math.PI * 2;
    const rr = initial ? 90 + Math.random() * 280 : 200 + Math.random() * 130;
    const { cx, cy } = this.center();
    return {
      x: cx + Math.cos(a) * rr,
      y: cy + Math.sin(a) * rr,
      vx: 0,
      vy: 0,
      col: [180, 170, 200],
      s: 0.6 + Math.random() * 1.4,
      a: initial ? 1 : 0,
    };
  }

  private nodes(): NodeState[] {
    const { t, on } = this;
    const tempo = this.opts.tempo ?? 1;
    let total = 0;
    for (const o of on) total += o;
    const { cx, cy } = this.center();
    const base = Math.min(this.W, this.H) * (0.155 + 0.032 * total);
    const R = base * (1 + 0.13 * Math.sin(t * 0.27 * tempo) + 0.07 * Math.sin(t * 0.13));
    const phi = t * 0.05 * tempo;
    const spin = t * 0.17 * tempo + 0.45 * Math.sin(t * 0.11);
    const out: NodeState[] = [];
    let cum = 0;
    for (let i = 0; i < FIELD_NODES.length; i++) {
      const o = on[i];
      const a = spin + ((cum + o * 0.5) / Math.max(0.001, total)) * Math.PI * 2;
      cum += o;
      const speak = this.speakSm[i];
      const listen = this.listenSm[i];
      const rr = R * this.leanSm[i] * (0.55 + 0.45 * o);
      const ex = Math.cos(a) * rr * 1.2;
      const ey = Math.sin(a) * rr * 0.74;
      out.push({
        x: cx + ex * Math.cos(phi) - ey * Math.sin(phi),
        y: cy + ex * Math.sin(phi) + ey * Math.cos(phi),
        on: o,
        speak,
        listen,
        c: FIELD_NODES[i].c,
        i,
      });
    }
    return out;
  }

  private step(dt: number, silent: boolean): void {
    this.t += dt;
    const { t } = this;
    const tempo = this.opts.tempo ?? 1;

    // Node reveal: approach the scroll target rather than snapping to it.
    if (!silent) {
      const progress = this.opts.progress();
      const target = reveal(progress);
      const k = 1 - Math.exp(-dt * 3.5);
      for (let i = 0; i < this.on.length; i++) this.on[i] += (target[i] - this.on[i]) * k;
      this.orb += (orbAlpha(progress) - this.orb) * k;
      const focusTarget = focusAt(progress);
      for (let i = 0; i < this.focus.length; i++) this.focus[i] += (focusTarget[i] - this.focus[i]) * k;
    } else {
      this.orb = 1;
    }

    const turn = this.turn;
    const age = t - turn.t0;
    // Smooth the turn envelope into each orb (rate 6/s: a turn change swells
    // in over ~250ms instead of snapping).
    {
      const env = turn.gap ? 0 : Math.sin(Math.min(1, age / turn.dur) * Math.PI);
      const k = 1 - Math.exp(-dt * 6);
      for (let i = 0; i < FIELD_NODES.length; i++) {
        const o = this.on[i];
        const speaking = turn.who === i;
        const speakT = Math.max(speaking ? env : 0, this.hover === i ? 0.85 * o : 0);
        const listenT = speaking ? 0 : env * o;
        const leanT = (speaking ? 1.1 : 0.92) * (1 + 0.09 * (speaking ? env : -env));
        this.speakSm[i] += (speakT - this.speakSm[i]) * k;
        this.listenSm[i] += (listenT - this.listenSm[i]) * k;
        this.leanSm[i] += (leanT - this.leanSm[i]) * k;
      }
    }
    const ns = this.nodes();
    const live = ns.filter((n) => n.on > 0.5);

    if (!turn.gap && age > turn.dur) {
      turn.gap = true;
      turn.t0 = t;
      turn.dur = 0.4 + Math.random() * 0.5;
    } else if (turn.gap && age > turn.dur) {
      turn.gap = false;
      turn.t0 = t;
      turn.beat = 0;
      turn.dur = (1.9 + Math.random() * 1.6) / tempo;
      const pool = live.filter((n) => n.i !== turn.who);
      const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : ns[0];
      turn.who = pick.i;
      const caption = this.orb > 0.5 ? FIELD_NODES[turn.who].caption : "";
      if (!silent && caption !== this.captionShown) {
        this.captionShown = caption;
        this.opts.onCaption?.(caption);
      }
      if (live.length > 2 && this.orb > 0.5 && Math.random() < 0.85) {
        const from = live[Math.floor(Math.random() * live.length)];
        const others = live.filter((n) => n.i !== from.i);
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
        this.ripples.push({ x: n.x, y: n.y, t0: t, amp: (0.7 + Math.random() * 0.45) * Math.max(0.3, n.on) * this.orb, c: n.c });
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
        if (n.on < 0.05) continue;
        const dx = n.x - p.x;
        const dy = n.y - p.y;
        const d2 = dx * dx + dy * dy + 900;
        const d = Math.sqrt(d2);
        const g = (8200 * n.on * (1 + 0.7 * n.speak)) / d2;
        fx += (dx / d) * g;
        fy += (dy / d) * g;
        const sw = (4600 * n.on) / d2;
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
    const inten = this.opts.waveIntensity ?? 1;
    const tempo = this.opts.tempo ?? 1;
    const d = this.img.data;
    const sxs = W / fw;
    const sys = H / fh;
    const rip = this.ripples;
    const nr = rip.length;
    const act = ns.filter((n) => n.on > 0.02);
    const na = act.length;
    const amps = act.map((n) => (0.9 + 0.34 * n.speak) * n.on);
    let lit = 0;
    for (const n of act) lit += n.on;
    // Hold total field energy steady as nodes join.
    const gain = inten * Math.max(0.55, 3 / (1 + lit));

    for (let y = 0; y < fh; y++) {
      const py = (y + 0.5) * sys;
      for (let x = 0; x < fw; x++) {
        const px = (x + 0.5) * sxs;
        let rr = 0;
        let gg = 0;
        let bb = 0;
        let u = 0;
        for (let i = 0; i < na; i++) {
          const n = act[i];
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
        }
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
            rr += r.c[0] * e * 0.42 + e * 30;
            gg += r.c[1] * e * 0.42 + e * 34;
            bb += r.c[2] * e * 0.42 + e * 42;
          }
        }
        const boost = gain * (0.72 + 0.5 * (0.5 + 0.5 * (u / (1 + Math.abs(u)))));
        const o = (y * fw + x) * 4;
        d[o] = Math.min(255, BASE[0] + rr * boost);
        d[o + 1] = Math.min(255, BASE[1] + gg * boost);
        d[o + 2] = Math.min(255, BASE[2] + bb * boost);
      }
    }
    this.bctx.putImageData(this.img, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgb(${BASE[0]},${BASE[1]},${BASE[2]})`;
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.buf, 0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    // Relational tethers between every lit pair.
    for (let i = 0; i < act.length; i++) {
      for (let j = i + 1; j < act.length; j++) {
        const a = act[i];
        const b = act[j];
        const o = Math.min(a.on, b.on);
        if (o < 0.05) continue;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const nx = -(b.y - a.y);
        const ny = b.x - a.x;
        const nl = Math.hypot(nx, ny) || 1;
        const bow = 46 * Math.sin(t * 0.5 + i * 1.3 + j) + 26 * (a.speak - b.speak);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(mx + (nx / nl) * bow, my + (ny / nl) * bow, b.x, b.y);
        ctx.strokeStyle = `rgba(210,200,235,${(0.045 + 0.055 * (a.speak + b.speak)) * o * this.orb})`;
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
        ctx.fillStyle = `rgba(${p.c[0]},${p.c[1]},${p.c[2]},${0.5 * fade * this.orb})`;
        ctx.fill();
      }
    }

    for (const r of rip) {
      const age = t - r.t0;
      const rad = age * RIPPLE_SPEED;
      const al = Math.exp(-age * 0.55) * r.amp * 0.28;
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
      // The orb body fades in with the step that introduces it; the aura
      // behind it does not wait.
      const vis = n.on * this.orb * this.focus[n.i];
      if (vis < 0.02) continue;
      const c = n.c;
      const pulse = 1 + 0.32 * n.speak + 0.12 * Math.sin(t * (1.8 + n.i * 0.2) + n.i);
      const R = Math.min(W, H) * 0.034 * pulse * (0.5 + 0.5 * vis);
      const g1 = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, R * 4.2);
      g1.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${(0.32 + 0.24 * n.speak) * vis})`);
      g1.addColorStop(0.25, `rgba(${c[0]},${c[1]},${c[2]},${0.07 * vis})`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.beginPath();
      ctx.arc(n.x, n.y, R * 4.2, 0, 6.2832);
      ctx.fill();
      const g2 = ctx.createRadialGradient(n.x - R * 0.25, n.y - R * 0.25, 0, n.x, n.y, R);
      g2.addColorStop(0, `rgba(255,255,255,${0.92 * vis})`);
      g2.addColorStop(0.45, `rgba(${c[0]},${c[1]},${c[2]},${0.85 * vis})`);
      g2.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0.04)`);
      ctx.fillStyle = g2;
      ctx.beginPath();
      ctx.arc(n.x, n.y, R, 0, 6.2832);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(n.x, n.y, R * (1.9 + 0.5 * n.listen), 0, 6.2832);
      ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${(0.09 + 0.26 * n.listen) * vis})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
  }
}
