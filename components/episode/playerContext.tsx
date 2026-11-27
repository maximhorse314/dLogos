"use client";

import React, { createContext, useCallback, useContext, useRef } from "react";

interface PlayerContextValue {
  registerAudio: (el: HTMLAudioElement | null) => void;
  seekTo: (seconds: number, autoplay?: boolean) => void;
  getCurrentSeconds: () => number;
  isPlaying: () => boolean;
  /** Subscribe to user seeks on the main player (fires on the audio `seeked`
   *  event with the new position). Returns an unsubscribe. */
  onSeek: (cb: (seconds: number) => void) => () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function EpisodePlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const seekListeners = useRef(new Set<(seconds: number) => void>());
  const detachRef = useRef<(() => void) | null>(null);

  const registerAudio = useCallback((el: HTMLAudioElement | null) => {
    detachRef.current?.();
    detachRef.current = null;
    audioRef.current = el;
    if (el) {
      const handler = () => {
        seekListeners.current.forEach((cb) => cb(el.currentTime));
      };
      el.addEventListener("seeked", handler);
      detachRef.current = () => el.removeEventListener("seeked", handler);
    }
  }, []);

  const onSeek = useCallback((cb: (seconds: number) => void) => {
    seekListeners.current.add(cb);
    return () => {
      seekListeners.current.delete(cb);
    };
  }, []);

  const seekTo = useCallback((seconds: number, autoplay = true) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = seconds;
    if (autoplay) void audio.play().catch(() => {});
    // The player lives in the hero; the <audio> element itself is visually
    // hidden (display:none), so scroll the hero into view instead — that's
    // where the waveform reflects the new position.
    if (typeof document !== "undefined") {
      const hero = document.getElementById("overview");
      hero?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const getCurrentSeconds = useCallback(
    () => audioRef.current?.currentTime ?? 0,
    []
  );

  const isPlaying = useCallback(
    () => !!audioRef.current && !audioRef.current.paused,
    []
  );

  return (
    <PlayerContext.Provider
      value={{ registerAudio, seekTo, getCurrentSeconds, isPlaying, onSeek }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function useEpisodePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("useEpisodePlayer must be used inside EpisodePlayerProvider");
  return ctx;
}
