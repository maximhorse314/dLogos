import {
  CAP,
  FADE_MS,
  FINISH_MS,
  NavigationProgressModel,
  SHOW_AFTER_MS,
  type ProgressFrame,
} from "../navigationProgress";

const FRAME = 16;

/** Plays `events` (time -> pending) and samples a frame every 16 ms until `until`. */
function play(events: Record<number, boolean>, until: number, reducedMotion = false) {
  const model = new NavigationProgressModel(reducedMotion);
  const frames: (ProgressFrame & { t: number })[] = [];
  const times = Object.keys(events).map(Number);
  for (let t = 0; t <= until; t += 1) {
    if (times.includes(t)) model.setPending(events[t], t);
    if (t % FRAME === 0) frames.push({ t, ...model.sample(t) });
  }
  return frames;
}

/** Every pair of consecutive samples in which the bar is visible both times moves forward or holds. */
function expectForwardOnly(frames: ProgressFrame[]) {
  for (let i = 1; i < frames.length; i += 1) {
    if (frames[i - 1].opacity > 0 && frames[i].opacity > 0) {
      expect(frames[i].value).toBeGreaterThanOrEqual(frames[i - 1].value);
    }
  }
}

const at = (frames: (ProgressFrame & { t: number })[], t: number) => frames.find((f) => f.t >= t)!;

test("a tap that commits inside the show delay never shows the bar", () => {
  const frames = play({ 0: true, [SHOW_AFTER_MS - 20]: false }, 1000);
  expect(frames.every((f) => f.opacity === 0)).toBe(true);
  expect(frames.at(-1)!.active).toBe(false);
});

test("a cached shell's commit on a slow phone (~380 ms, 4x throttled) never shows the bar", () => {
  const frames = play({ 0: true, 380: false }, 1000);
  expect(frames.every((f) => f.opacity === 0)).toBe(true);
});

test("a waiting tap shows after the delay, eases towards the cap, never past it", () => {
  const frames = play({ 0: true }, 20_000);
  expect(at(frames, SHOW_AFTER_MS - FRAME).opacity).toBe(0);
  expect(at(frames, SHOW_AFTER_MS).opacity).toBe(1);
  expect(at(frames, 1000).value).toBeGreaterThan(0.3);
  expect(at(frames, 1000).value).toBeLessThan(0.6);
  expect(frames.every((f) => f.value <= CAP)).toBe(true);
  expect(frames.at(-1)!.value).toBeGreaterThan(CAP - 0.01);
  expectForwardOnly(frames);
});

test("commit completes the bar to 100 %, then it fades and stops", () => {
  const frames = play({ 0: true, 3000: false }, 4000);
  expectForwardOnly(frames);
  const done = at(frames, 3000 + FINISH_MS);
  expect(done.value).toBe(1);
  expect(done.opacity).toBe(1);
  const gone = at(frames, 3000 + FINISH_MS + FADE_MS);
  expect(gone.opacity).toBe(0);
  expect(gone.active).toBe(false);
});

test("a second tap while the first waits keeps the bar's progress (the link store stays pending)", () => {
  // The store reports one pending span for both taps; the model sees no change at the switch.
  const model = new NavigationProgressModel();
  model.setPending(true, 0);
  const before = model.sample(1500).value;
  model.setPending(true, 1500); // the second tap: still pending, no reset
  const after = model.sample(1516).value;
  expect(after).toBeGreaterThanOrEqual(before);
});

test("a tap made while the bar finishes never moves the visible bar back", () => {
  // Commit at 2 s, a new tap 100 ms later that waits 2 s, then commits.
  const frames = play({ 0: true, 2000: false, 2100: true, 4100: false }, 5000);
  expectForwardOnly(frames);
  // The first bar completes and fades out fully before the second appears from 0.
  const fadedOut = at(frames, 2000 + FINISH_MS + FADE_MS);
  expect(fadedOut.opacity).toBe(0);
  const second = frames.filter((f) => f.t > 2000 + FINISH_MS + FADE_MS && f.opacity > 0);
  expect(second.length).toBeGreaterThan(0);
  expect(second.at(-1)!.value).toBe(1);
});

test("a pending flicker (false then true in quick succession) never shows a backwards jump", () => {
  const frames = play({ 0: true, 1000: false, 1001: true, 3000: false }, 4000);
  expectForwardOnly(frames);
});

test("frames sampled late still move forward only", () => {
  const model = new NavigationProgressModel();
  model.setPending(true, 0);
  const values = [500, 499, 2000, 1999, 6000].map((t) => model.sample(t).value);
  for (let i = 1; i < values.length; i += 1) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
});

test("reduced motion: the bar sits at the cap and disappears on commit, no easing", () => {
  const frames = play({ 0: true, 2000: false }, 3000, true);
  const shown = frames.filter((f) => f.opacity > 0);
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((f) => f.value === CAP)).toBe(true);
  expect(at(frames, 2000).opacity).toBe(0);
  expect(frames.at(-1)!.active).toBe(false);
});
