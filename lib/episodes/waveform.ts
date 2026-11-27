/**
 * Deterministic pseudo-waveform seeded from the episode id. Pure function of
 * (episodeId, count) so the server and client render identical bar heights —
 * no Math.random, no hydration mismatch. Heights are normalized to [0.18, 1].
 *
 * Shared by the episode player and the moment-share scrubber.
 */
export function buildWaveform(episodeId: string, count: number): number[] {
  // Seed from the character codes of the id (xfnv1a-style hash).
  let seed = 0x811c9dc5;
  for (let i = 0; i < episodeId.length; i++) {
    seed ^= episodeId.charCodeAt(i);
    seed = Math.imul(seed, 0x01000193);
  }
  // Mulberry32 PRNG advanced from the seed — deterministic per id.
  let state = seed >>> 0;
  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    // Layer a slow sine envelope with per-bar noise so it reads like a real
    // waveform rather than uniform static.
    const envelope = 0.5 + 0.5 * Math.sin((i / count) * Math.PI * 3 + (seed % 7));
    const noise = next();
    const h = 0.18 + (0.45 * envelope + 0.55 * noise) * 0.82;
    bars.push(Math.min(1, h));
  }
  return bars;
}
