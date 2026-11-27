"use client";

import React from "react";

interface PlayerState {
  /** Current playhead position in seconds (mock). */
  currentSeconds: number;
  /** Whether the mock player is "playing". */
  playing: boolean;
  /** Seek the player to a timestamp and scroll the hero into view. */
  seek: (seconds: number) => void;
  togglePlay: () => void;
}

const PlayerContext = React.createContext<PlayerState | null>(null);

export function EpisodePlayerProvider({
  durationSeconds,
  children,
}: {
  durationSeconds: number;
  children: React.ReactNode;
}) {
  const [currentSeconds, setCurrentSeconds] = React.useState(0);
  const [playing, setPlaying] = React.useState(false);

  const seek = React.useCallback((seconds: number) => {
    setCurrentSeconds(Math.max(0, Math.min(seconds, durationSeconds)));
    setPlaying(true);
    // Bring the player into view so the seek is visible.
    if (typeof document !== "undefined") {
      const hero = document.getElementById("episode-hero");
      hero?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [durationSeconds]);

  const togglePlay = React.useCallback(() => setPlaying((p) => !p), []);

  const value = React.useMemo(
    () => ({ currentSeconds, playing, seek, togglePlay }),
    [currentSeconds, playing, seek, togglePlay]
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function useEpisodePlayer(): PlayerState {
  const ctx = React.useContext(PlayerContext);
  if (!ctx) {
    // Safe no-op fallback so components can render outside the provider.
    return { currentSeconds: 0, playing: false, seek: () => {}, togglePlay: () => {} };
  }
  return ctx;
}

/** Format seconds → "1:24:30" (or "4:12" under an hour). */
export function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
