"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Pause, Play, Square } from "lucide-react";

/**
 * An episode card's play / pause / stop controls — `V3LatestEpisodes`' inline
 * audio, as one small island per card. The original keeps ONE `Audio` and one
 * `playingId` for the whole grid (starting a card stops the last); here that is
 * a module-level store every card's island subscribes to, so the cards stay
 * server-rendered and still behave as one player.
 */

type PlayerState = { playingId: string | null; loadingId: string | null };

let state: PlayerState = { playingId: null, loadingId: null };
let audio: HTMLAudioElement | null = null;
// Live islands. The original stops its audio when the grid unmounts; a swap
// ("More") remounts every card in the same commit, so only a count that stays
// at zero past the commit means the grid is really gone (navigated away).
let mounted = 0;
const listeners = new Set<() => void>();
const SERVER_STATE: PlayerState = { playingId: null, loadingId: null };

function set(next: Partial<PlayerState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function play(id: string, url: string) {
  if (state.playingId === id) {
    audio?.pause();
    set({ playingId: null });
    return;
  }
  audio?.pause();
  set({ playingId: null, loadingId: id });
  const next = new Audio(url);
  audio = next;
  next.addEventListener(
    "canplay",
    () => {
      set({ loadingId: null, playingId: id });
      next.play().catch(() => set({ playingId: null }));
    },
    { once: true },
  );
  next.addEventListener("ended", () => set({ playingId: null }));
  next.addEventListener("error", () => set({ loadingId: null, playingId: null }));
  next.load();
}

function stop() {
  audio?.pause();
  audio = null;
  set({ playingId: null, loadingId: null });
}

export function EpisodePlayButton({ id, url }: { id: string; url: string | null }) {
  const { playingId, loadingId } = useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
  const isPlaying = playingId === id;
  const isLoading = loadingId === id;

  useEffect(() => {
    mounted += 1;
    return () => {
      mounted -= 1;
      setTimeout(() => mounted === 0 && stop(), 0);
    };
  }, []);

  return (
    <>
      {isLoading && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none z-10">
          <div
            className="absolute inset-y-0 w-1/3"
            style={{
              background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.15) 50%, transparent 100%)",
              animation: "epShimmer 1.8s ease-in-out infinite",
            }}
          />
        </div>
      )}
      {isPlaying ? (
        <div className="relative flex items-center gap-2 z-10">
          <button
            type="button"
            onClick={() => {
              audio?.pause();
              set({ playingId: null });
            }}
            className="w-12 h-12 rounded-full bg-white/80 dark:bg-dld-white/10 dark:backdrop-blur flex items-center justify-center text-gray-900 dark:text-white hover:bg-white dark:hover:bg-dld-white/20 transition-colors"
            title="Pause"
          >
            <Pause className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={stop}
            className="w-8 h-8 rounded-full bg-white/60 dark:bg-dld-white/10 flex items-center justify-center text-gray-700 dark:text-white/70 hover:bg-white dark:hover:bg-dld-white/20 transition-colors"
            title="Stop"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => url && play(id, url)}
          disabled={isLoading}
          aria-label="Play episode"
          className="relative w-12 h-12 rounded-full bg-white/80 dark:bg-dld-white/10 dark:backdrop-blur flex items-center justify-center text-gray-900 dark:text-white hover:bg-white dark:hover:bg-dld-white/20 transition-colors group-hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed z-10"
        >
          {isLoading ? (
            <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
          ) : (
            <Play className="w-5 h-5 ml-0.5" />
          )}
        </button>
      )}
    </>
  );
}
