"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { formatMs, parseTimeParam } from "@/lib/episodes/time";
import { buildWaveform } from "@/lib/episodes/waveform";
import { registerAudio } from "./player";

/** Number of vertical bars in the waveform. */
const BAR_COUNT = 120;

/**
 * The hero's SoundCloud-style player — a copy of
 * `components/episode/EpisodeWaveformPlayer.tsx` with two changes:
 *
 * - The hidden `<audio>` registers with the page's player store (`player.ts`)
 *   instead of a context. `?t=` arrives as `initialSeconds`, or with `fromUrl` (the episode
 *   page, whose hero is cached and cannot read the query string) from the URL on mount.
 * - The chapter ticks and the timestamped-comment markers are server markup
 *   (`children`), streamed in when their reads land, so the player itself never
 *   waits on them or remounts. They position themselves from `--duration`,
 *   which this island sets on the track. A marker is a `data-seek` control; the
 *   track ignores pointer-downs on it (the original stops propagation).
 *
 * `autoPlay` (or `?play=1` with `fromUrl`) starts playback on arrival. A browser allows that after the click
 * that navigated here in-app; after a cold load it may refuse, and the player
 * just waits for the play button.
 */
export function WaveformPlayer({
  audioUrl,
  title,
  episodeId,
  durationSeconds,
  initialSeconds,
  autoPlay = false,
  fromUrl = false,
  scrollAnchorId = "overview",
  children,
}: {
  audioUrl: string;
  title: string;
  /** Seeds the deterministic pseudo-waveform (SSR-stable). */
  episodeId: string;
  /** Fallback duration before the audio metadata loads (seconds). */
  durationSeconds: number | null;
  /** `?t=`: where playback starts. */
  initialSeconds: number | null;
  /** Start playing on arrival. */
  autoPlay?: boolean;
  /** Read `?t=` and `?play=1` from the URL on mount, in place of `initialSeconds` / `autoPlay`. */
  fromUrl?: boolean;
  /** The element a timestamp click scrolls into view (`player.ts` `seekTo`). */
  scrollAnchorId?: string;
  /** The chapter ticks and comment markers (server markup). */
  children?: React.ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(initialSeconds ?? 0);
  const [metaDuration, setMetaDuration] = useState<number | null>(null);
  const [hoverFraction, setHoverFraction] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const bars = useMemo(() => buildWaveform(episodeId, BAR_COUNT), [episodeId]);

  const duration =
    metaDuration && metaDuration > 0 ? metaDuration : durationSeconds && durationSeconds > 0 ? durationSeconds : 0;

  useEffect(() => {
    registerAudio(audioRef.current, scrollAnchorId);
    return () => registerAudio(null);
  }, [scrollAnchorId]);

  // Seek to ?t= on mount (plain seconds or 1h24m30s form), then honour ?play=1 —
  // once: the param is dropped so a reload doesn't replay.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const query = fromUrl ? new URLSearchParams(window.location.search) : null;
    const start = query ? parseTimeParam(query.get("t")) : initialSeconds;
    // The seek fires `timeupdate`, which moves the waveform's cursor.
    if (start !== null) audio.currentTime = start;
    if (!(query ? query.get("play") === "1" : autoPlay)) return;
    void audio.play().catch(() => {});
    const url = new URL(window.location.href);
    url.searchParams.delete("play");
    window.history.replaceState(window.history.state, "", url);
  }, [initialSeconds, autoPlay, fromUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrent(audio.currentTime);
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setMetaDuration(audio.duration);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onPause);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onPause);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  }, []);

  const seekToFraction = useCallback(
    (fraction: number) => {
      const audio = audioRef.current;
      if (!audio || duration <= 0) return;
      const target = Math.max(0, Math.min(1, fraction)) * duration;
      audio.currentTime = target;
      setCurrent(target);
    },
    [duration],
  );

  const fractionFromEvent = (clientX: number): number => {
    const track = trackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    return (clientX - rect.left) / rect.width;
  };

  // Pointer-driven scrub: click anywhere to seek, drag to scrub continuously.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest("[data-seek]")) return;
    e.preventDefault();
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    seekToFraction(fractionFromEvent(e.clientX));
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const fraction = fractionFromEvent(e.clientX);
    setHoverFraction(fraction);
    if (dragging) seekToFraction(fraction);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // capture may already be released
    }
  };

  const playedFraction = duration > 0 ? current / duration : 0;

  return (
    <div className="flex items-center gap-3 sm:gap-4">
      {/* With a known duration nothing needs the file before play (a feed's server may send the whole
          episode for "metadata"); without one, its metadata gives the waveform its length. */}
      <audio ref={audioRef} preload={durationSeconds ? "none" : "metadata"} src={audioUrl} title={title} className="hidden" />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause episode" : "Play episode"}
        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet text-white shadow-md shadow-dld-violet/20 transition hover:opacity-90 sm:h-14 sm:w-14"
      >
        {playing ? <Pause className="h-5 w-5 sm:h-6 sm:w-6" /> : <Play className="ml-0.5 h-5 w-5 sm:h-6 sm:w-6" />}
      </button>

      <div className="min-w-0 flex-1">
        <div
          ref={trackRef}
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={() => setHoverFraction(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seekToFraction(playedFraction + 0.02);
            else if (e.key === "ArrowLeft") seekToFraction(playedFraction - 0.02);
          }}
          className="relative h-14 cursor-pointer touch-none select-none sm:h-16"
          style={{ "--duration": duration || 1 } as React.CSSProperties}
        >
          <div className="flex h-full items-center gap-[1.5px]">
            {bars.map((h, i) => {
              const barFraction = i / bars.length;
              const played = barFraction <= playedFraction;
              const hovered = hoverFraction !== null && barFraction <= hoverFraction && !played;
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-full ${
                    played ? "bg-dld-violet" : hovered ? "bg-dld-violet/40" : "bg-gray-300 dark:bg-white/15"
                  }`}
                  style={{ height: `${Math.round(h * 100)}%` }}
                />
              );
            })}
          </div>
          {duration > 0 && children}
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px]">
          <span className="font-mono tabular-nums text-dld-violet">{formatMs(current * 1000)}</span>
          <span className="font-mono tabular-nums text-gray-400">{duration > 0 ? formatMs(duration * 1000) : "--:--"}</span>
        </div>
      </div>
    </div>
  );
}
