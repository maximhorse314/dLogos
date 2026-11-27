/**
 * Moment deep-link path builder. Parsing lives in `lib/episodes/time.ts`
 * (`parseTimeParam` — the single canonical ?t= parser, also used by the
 * waveform player's built-in seek-on-mount).
 */
export function buildMomentPath(podcastSlug: string, episodeSlug: string, seconds: number): string {
  return `/podcasts/${podcastSlug}/episodes/${episodeSlug}?t=${seconds}`;
}
