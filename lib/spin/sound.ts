/**
 * The machine's sounds, synthesized in WebAudio so the prototype ships no
 * audio files. Browsers refuse to play anything before a user gesture; the
 * SPIN press is that gesture, so `unlock()` is called from it and everything
 * after just works.
 *
 * Every function is a no-op when muted, when WebAudio is missing (jsdom,
 * old browsers) or before `unlock()`. Nothing here can throw into the UI.
 */

const STORAGE_KEY = "spin:muted";

type AudioCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

export function readMuted(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMuted(next: boolean): void {
  muted = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  } catch {
    /* private mode: the toggle still works for this visit */
  }
  if (master && ctx) master.gain.setTargetAtTime(next ? 0 : 0.22, ctx.currentTime, 0.01);
}

/** Call from a user gesture. Safe to call on every press. */
export function unlock(): void {
  if (typeof window === "undefined") return;
  try {
    if (!ctx) {
      const Ctor: AudioCtor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.22;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

interface Tone {
  type: OscillatorType;
  from: number;
  to?: number;
  at?: number;
  dur: number;
  gain?: number;
}

function tone({ type, from, to, at = 0, dur, gain = 0.5 }: Tone): void {
  if (!ctx || !master || muted) return;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur: number, gain: number, filterFrom: number, filterTo: number, at = 0): void {
  if (!ctx || !master || muted) return;
  const t0 = ctx.currentTime + at;
  const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(filterFrom, t0);
  filter.frequency.exponentialRampToValueAtTime(filterTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(g).connect(master);
  src.start(t0);
}

/** One reel cut. `side` detunes the two reels so they read as two machines. */
export function tick(side: "left" | "right" = "left"): void {
  tone({ type: "square", from: side === "left" ? 1450 : 980, dur: 0.028, gain: 0.16 });
}

/** A reel landing. Low, short, physical. */
export function thunk(): void {
  tone({ type: "sine", from: 170, to: 52, dur: 0.2, gain: 0.9 });
  noise(0.07, 0.35, 900, 200);
}

/** The verdict word hitting the glass. */
export function stampHit(): void {
  tone({ type: "sawtooth", from: 196, to: 98, dur: 0.32, gain: 0.5 });
  tone({ type: "triangle", from: 784, dur: 0.5, gain: 0.35, at: 0.02 });
  noise(0.16, 0.4, 3000, 400);
}

/** A live nomination. Four rising notes, the oldest sound in any arcade. */
export function jackpot(): void {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    tone({ type: "triangle", from: f, dur: 0.22, gain: 0.5, at: i * 0.085 });
    tone({ type: "square", from: f * 2, dur: 0.1, gain: 0.12, at: i * 0.085 });
  });
}

/** The pair thrown off the stage. */
export function whoosh(): void {
  noise(0.24, 0.45, 2400, 300);
}

/** A yes. */
export function cheer(): void {
  [392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    tone({ type: "triangle", from: f, dur: 0.26, gain: 0.42, at: i * 0.06 });
  });
  noise(0.5, 0.18, 6000, 2500, 0.1);
}

/** The button going down. */
export function press(): void {
  tone({ type: "sine", from: 320, to: 90, dur: 0.12, gain: 0.7 });
}
