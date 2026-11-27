/**
 * The hero word field's geometry, pure so it can be tested: where a word's
 * ink is, how many of those points the particles take, and which particle
 * goes where so a morph reads left to right like handwriting.
 */

export interface Point {
  x: number;
  y: number;
}

/** True for a word set in Greek, which needs a serif that carries Greek glyphs. */
export function isGreek(text: string): boolean {
  return /[Ͱ-Ͽἀ-῿]/.test(text);
}

/**
 * The inked points of an RGBA buffer (a word drawn on a transparent canvas),
 * sampled on a `step`-pixel grid, at each cell's centre.
 */
export function inkedPoints(data: ArrayLike<number>, width: number, height: number, step: number, threshold = 128): Point[] {
  const points: Point[] = [];
  const s = Math.max(1, Math.floor(step));
  const half = Math.floor(s / 2);
  for (let y = half; y < height; y += s) {
    for (let x = half; x < width; x += s) {
      if (data[(y * width + x) * 4 + 3] >= threshold) points.push({ x, y });
    }
  }
  return points;
}

/**
 * `count` points spread evenly over `points`. With fewer points than
 * particles, points repeat (two particles share a spot and read as a denser
 * dot); with more, an even stride keeps the whole word covered.
 */
export function spreadPick(points: readonly Point[], count: number): Point[] {
  if (points.length === 0 || count <= 0) return [];
  const out: Point[] = new Array(count);
  const stride = points.length / count;
  for (let i = 0; i < count; i++) {
    out[i] = points[Math.floor(i * stride) % points.length];
  }
  return out;
}

/**
 * Which target each particle takes: particles and targets both ordered by x
 * (then y), matched rank to rank, so the leftmost particles fill the leftmost
 * strokes and nothing crosses the whole word on its way. Returns the target
 * index for each particle index.
 */
export function orderedAssignment(particles: readonly Point[], targets: readonly Point[]): number[] {
  const n = particles.length;
  const byX = (list: readonly Point[]) =>
    list
      .map((p, i) => i)
      .sort((a, b) => list[a].x - list[b].x || list[a].y - list[b].y);
  const particleOrder = byX(particles);
  const targetOrder = byX(targets);
  const out = new Array<number>(n);
  for (let rank = 0; rank < n; rank++) {
    out[particleOrder[rank]] = targetOrder[Math.min(targetOrder.length - 1, Math.floor((rank * targetOrder.length) / n))];
  }
  return out;
}

/**
 * The font size at which a word fills `fill` of the box's width without
 * passing `heightShare` of its height. `widthAt100` is the word's measured
 * width at 100px.
 */
export function fitFontSize(widthAt100: number, boxWidth: number, boxHeight: number, fill = 0.88, heightShare = 0.74): number {
  if (widthAt100 <= 0) return Math.round(boxHeight * heightShare);
  const byWidth = (boxWidth * fill * 100) / widthAt100;
  return Math.max(12, Math.floor(Math.min(byWidth, boxHeight * heightShare)));
}

/** How long the field holds each word, in ms, once it has formed. The brand name stays longest. */
export function holdFor(wordIndex: number): number {
  return wordIndex === 0 ? 3600 : 4800;
}
