/**
 * FOMO-optimized "next goal" milestone.
 *
 * The progress bar should always read ~85–98% full so there's a visible,
 * nearly-reached target. Two stages:
 *
 *  1. Prefer an ICONIC round number ("1K", "5K") that lands inside the 85–98%
 *     band, so the displayed goal reads cleanly.
 *  2. If no iconic number fits — the round-number ladder has gaps WIDER than the
 *     band between most rungs (the tightest "nice" ratio is 1.2, but the band
 *     only tolerates 0.98/0.85 ≈ 1.153) — synthesize a tidy number ~90% full so
 *     the bar is never left under-filled.
 *
 * The old implementation skipped stage 2 and jumped to the next sparse rung,
 * which under-filled the bar in every gap (e.g. 978 votes → goal 1.5K, 65% full).
 *
 * Used by every surface that renders "Next goal" so the number is consistent.
 */
export function getFOMOMilestone(count: number): number {
  if (count <= 0) return 10;

  const minMilestone = count / 0.98; // keep the bar ≤ 98% full
  const maxMilestone = count / 0.85; // keep the bar ≥ 85% full

  // Iconic round numbers, preferred when one lands in the band.
  const iconic = [
    10, 15, 20, 25, 30, 40, 50, 75, 100,
    150, 200, 250, 300, 400, 500, 750, 1000, 1200,
    1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000,
    15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000,
    150000, 200000, 250000, 500000, 750000, 1000000,
  ];
  for (const num of iconic) {
    if (num >= minMilestone && num <= maxMilestone) return num;
  }

  // No iconic rung fits → synthesize a tidy goal ~90% full. The step is ~5% of
  // the target, so the result is a clean multiple (50s near a thousand, 500s
  // near ten-thousand, …) and the fill always lands in [~86%, 90%].
  const target = count / 0.9;
  const step = Math.max(5, 5 * Math.pow(10, Math.floor(Math.log10(target)) - 2));
  return Math.ceil(target / step) * step;
}
