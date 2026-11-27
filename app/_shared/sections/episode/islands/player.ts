/**
 * THE PAGE'S ONE PLAYER, as a module-level store — the App Router stand-in for
 * `components/episode/playerContext.tsx`. The Pages route wraps the whole page
 * in a context provider so every section can seek the hero's `<audio>`; here
 * the sections are server markup, so the islands that need the player (the
 * waveform, which registers the element; the composer, the transcript, the
 * share-moment popover, the ActionHost's `data-seek` clicks) share this module
 * instead. Same API as the context.
 *
 * One player per page: the episode page's hero, or the podcast page's featured
 * episode (with more than one featured episode, the last one mounted is "the" player).
 */

let audio: HTMLAudioElement | null = null;
let anchorId = "overview";
let detach: (() => void) | null = null;
const seekListeners = new Set<(seconds: number) => void>();

/** Register the page's `<audio>`; `scrollAnchorId` is the element a seek brings into view. */
export function registerAudio(el: HTMLAudioElement | null, scrollAnchorId = "overview"): void {
  detach?.();
  detach = null;
  audio = el;
  anchorId = scrollAnchorId;
  if (el) {
    const handler = () => seekListeners.forEach((cb) => cb(el.currentTime));
    el.addEventListener("seeked", handler);
    detach = () => el.removeEventListener("seeked", handler);
  }
}

/** Subscribe to seeks on the player (the audio `seeked` event). Returns an unsubscribe. */
export function onSeek(cb: (seconds: number) => void): () => void {
  seekListeners.add(cb);
  return () => {
    seekListeners.delete(cb);
  };
}

/**
 * Jump to `seconds`. By default it plays and scrolls the player's anchor into
 * view (the `<audio>` is hidden; the waveform shows the new position) — the
 * context's `seekTo`. `quiet` only moves the playhead (the waveform's own markers).
 */
export function seekTo(seconds: number, { quiet = false }: { quiet?: boolean } = {}): void {
  if (!audio) return;
  audio.currentTime = seconds;
  if (quiet) return;
  void audio.play().catch(() => {});
  document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * A page ActionHost's `data-seek` handler (`useDelegatedClicks`' `onClick`): every
 * timestamp chip seeks the page's player. True when the click was a seek.
 */
export function seekClick(target: Element, event: Event): boolean {
  const chip = target.closest<HTMLElement>("[data-seek]");
  if (!chip) return false;
  event.preventDefault();
  seekTo(Number(chip.dataset.seek) || 0, { quiet: chip.hasAttribute("data-seek-quiet") });
  return true;
}

export function getCurrentSeconds(): number {
  return audio?.currentTime ?? 0;
}

export function isPlaying(): boolean {
  return !!audio && !audio.paused;
}
