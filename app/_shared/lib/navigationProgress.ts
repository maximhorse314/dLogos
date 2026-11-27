/**
 * The top progress bar's motion, without the DOM: `NavigationProgress` feeds it the tap's
 * pending state and samples it once a frame. Time is passed in, so tests drive it by hand.
 *
 * The bar only moves forward while it is visible. It shows `SHOW_AFTER_MS` after a tap that
 * still waits, eases towards `CAP` (`CAP - value` shrinks by e every `EASE_MS`), and on commit
 * runs to 1 in `FINISH_MS`, then fades in `FADE_MS`. A second tap while one waits keeps the
 * bar where it is (the link store stays pending across the switch). A tap made while the bar
 * finishes waits for the fade: the bar goes back to 0 only once it is invisible. Reduced
 * motion: the bar sits at `CAP` while it shows and disappears on commit, no easing, no fade.
 */

/** A tap the router answers from its cache commits inside this, a slow phone included (a cached
 *  shell's commit took ~380 ms on a 4x-throttled phone), so the bar never flashes on it; a tap that
 *  waits for the server (seconds) shows the bar 0.4 s in (caching.md §7). */
export const SHOW_AFTER_MS = 400;
export const CAP = 0.9;
export const EASE_MS = 1400;
export const FINISH_MS = 200;
export const FADE_MS = 300;

export interface ProgressFrame {
  /** 0..1, the bar's `scaleX`. */
  value: number;
  opacity: number;
  /** Whether the bar still needs frames (it is showing, or a tap waits for the show delay). */
  active: boolean;
}

type Phase = "idle" | "growing" | "finishing";

export class NavigationProgressModel {
  private pending = false;
  private pendingSince = 0;
  private phase: Phase = "idle";
  private value = 0;
  private opacity = 0;
  private last = 0;
  private finishStart = 0;
  private finishFrom = 0;

  constructor(private readonly reducedMotion = false) {}

  setPending(pending: boolean, now: number): void {
    if (pending === this.pending) return;
    this.pending = pending;
    if (pending) {
      this.pendingSince = now;
      return;
    }
    if (this.phase !== "growing") return;
    this.advance(now);
    this.phase = "finishing";
    this.finishStart = now;
    this.finishFrom = this.value;
  }

  sample(now: number): ProgressFrame {
    this.advance(now);
    return {
      value: this.value,
      opacity: this.opacity,
      active: this.phase !== "idle" || this.pending,
    };
  }

  private advance(now: number): void {
    if (this.phase === "finishing") {
      const t = now - this.finishStart;
      if (this.reducedMotion || t >= FINISH_MS + FADE_MS) {
        // Invisible for at least this frame, so the reset to 0 is never seen; a tap made
        // meanwhile shows its bar from the next frame.
        this.phase = "idle";
        this.value = 0;
        this.opacity = 0;
        return;
      }
      const k = Math.min(1, t / FINISH_MS);
      const eased = 1 - (1 - k) ** 3;
      this.value = Math.max(this.value, this.finishFrom + (1 - this.finishFrom) * eased);
      this.opacity = t <= FINISH_MS ? 1 : 1 - (t - FINISH_MS) / FADE_MS;
      return;
    }
    if (this.phase === "idle") {
      if (!this.pending || now - this.pendingSince < SHOW_AFTER_MS) return;
      this.phase = "growing";
      this.value = this.reducedMotion ? CAP : 0;
      this.opacity = 1;
      this.last = now;
    }
    // growing
    if (!this.reducedMotion && now > this.last) {
      this.value += (CAP - this.value) * (1 - Math.exp(-(now - this.last) / EASE_MS));
    }
    this.last = Math.max(this.last, now);
  }
}
