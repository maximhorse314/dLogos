"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/router";
import { Pause, Play } from "lucide-react";
import { parseTimeParam, formatMs } from "@/lib/episodes/time";
import { buildWaveform } from "@/lib/episodes/waveform";
import { useEpisodePlayer } from "./playerContext";
import { imageUrlOr } from "@/lib/images/renderable";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";

/** Number of vertical bars in the waveform. */
const BAR_COUNT = 120;

export interface WaveformChapter {
  title: string;
  start_ms: number;
}

export interface WaveformMarker {
  timestamp_ms: number;
  label: string;
  /** Commenter avatar — rendered as a mini teal hexagon (SoundCloud-style). */
  avatarUrl?: string | null;
  /** Fallback initials inside the hexagon when there's no avatar. */
  initials?: string;
}

interface Props {
  audioUrl: string;
  title: string;
  /** Episode id — seeds the deterministic pseudo-waveform (SSR-stable). */
  episodeId: string;
  /** Fallback duration before audio metadata loads (seconds). */
  durationSeconds?: number | null;
  chapters?: WaveformChapter[];
  markers?: WaveformMarker[];
}

/**
 * SoundCloud-style waveform player. Renders a hidden native <audio> element for
 * playback (registered with EpisodePlayerProvider so seekTo / getCurrentSeconds
 * / ?t= deep links keep working) behind a large play button and an interactive
 * waveform timeline with chapter ticks and timestamped fan-comment markers.
 */
export function EpisodeWaveformPlayer({
  audioUrl,
  title,
  episodeId,
  durationSeconds,
  chapters = [],
  markers = [],
}: Props) {
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const { registerAudio } = useEpisodePlayer();

  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [metaDuration, setMetaDuration] = useState<number | null>(null);
  const [hoverFraction, setHoverFraction] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const bars = useMemo(() => buildWaveform(episodeId, BAR_COUNT), [episodeId]);

  // Prefer real metadata duration; fall back to the episode's known duration.
  const duration =
    metaDuration && metaDuration > 0
      ? metaDuration
      : durationSeconds && durationSeconds > 0
        ? durationSeconds
        : 0;

  // Register the hidden audio element with the shared player context so chapter
  // jumps, timestamped-comment jumps, and ?t= deep links route through it.
  useEffect(() => {
    registerAudio(audioRef.current);
    return () => registerAudio(null);
  }, [registerAudio]);

  // Seek to ?t= on mount (plain seconds or 1h24m30s form).
  useEffect(() => {
    if (!router.isReady) return;
    const t = parseTimeParam(
      Array.isArray(router.query.t) ? router.query.t[0] : router.query.t
    );
    if (t !== null && audioRef.current) {
      audioRef.current.currentTime = t;
      setCurrent(t);
    }
  }, [router.isReady, router.query.t]);

  // Wire the audio element's playback events to local UI state.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTime = () => setCurrent(audio.currentTime);
    const onMeta = () => {
      if (Number.isFinite(audio.duration)) setMetaDuration(audio.duration);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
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
      const clamped = Math.max(0, Math.min(1, fraction));
      const target = clamped * duration;
      audio.currentTime = target;
      setCurrent(target);
    },
    [duration]
  );

  const fractionFromEvent = useCallback(
    (clientX: number): number => {
      const track = trackRef.current;
      if (!track) return 0;
      const rect = track.getBoundingClientRect();
      return (clientX - rect.left) / rect.width;
    },
    []
  );

  // Pointer-driven scrub: click anywhere to seek, drag to scrub continuously.
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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
    if (dragging) {
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // capture may already be released
      }
    }
  };
  const onPointerLeave = () => {
    setHoverFraction(null);
  };

  const playedFraction = duration > 0 ? current / duration : 0;

  return (
    <div className="flex items-center gap-3 sm:gap-4">
      {/* Hidden native audio — playback source, no visible controls. */}
      <audio ref={audioRef} preload="metadata" src={audioUrl} title={title} className="hidden" />

      {/* Circular play / pause button */}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? "Pause episode" : "Play episode"}
        className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full bg-dld-violet text-white shadow-md shadow-dld-violet/20 transition hover:opacity-90 sm:h-14 sm:w-14"
      >
        {playing ? (
          <Pause className="h-5 w-5 sm:h-6 sm:w-6" />
        ) : (
          <Play className="ml-0.5 h-5 w-5 sm:h-6 sm:w-6" />
        )}
      </button>

      {/* Waveform + time labels */}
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
          onPointerLeave={onPointerLeave}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") seekToFraction(playedFraction + 0.02);
            else if (e.key === "ArrowLeft") seekToFraction(playedFraction - 0.02);
          }}
          className="relative h-14 cursor-pointer touch-none select-none sm:h-16"
        >
          {/* bars */}
          <div className="flex h-full items-center gap-[1.5px]">
            {bars.map((h, i) => {
              const barFraction = i / bars.length;
              const played = barFraction <= playedFraction;
              const hovered =
                hoverFraction !== null && barFraction <= hoverFraction && !played;
              return (
                <div
                  key={i}
                  className={`flex-1 rounded-full ${
                    played
                      ? "bg-dld-violet"
                      : hovered
                        ? "bg-dld-violet/40"
                        : "bg-gray-300 dark:bg-white/15"
                  }`}
                  style={{ height: `${Math.round(h * 100)}%` }}
                />
              );
            })}
          </div>

          {/* chapter ticks — thin gold marks at fractional positions */}
          {duration > 0 &&
            chapters.map((c, i) => {
              const left = (c.start_ms / 1000 / duration) * 100;
              if (left < 0 || left > 100) return null;
              return (
                <span
                  key={`ch-${i}`}
                  className="pointer-events-none absolute top-0 h-full w-px bg-dld-gold2/70"
                  style={{ left: `${left}%` }}
                  title={c.title}
                />
              );
            })}

          {/* timestamped fan-comment markers — teal dots along the bottom edge */}
          {duration > 0 &&
            markers.map((m, i) => {
              const left = (m.timestamp_ms / 1000 / duration) * 100;
              if (left < 0 || left > 100) return null;
              return (
                <button
                  key={`mk-${i}`}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    seekToFraction(m.timestamp_ms / 1000 / duration);
                  }}
                  className="group/marker absolute -bottom-0.5 z-10 -translate-x-1/2"
                  style={{ left: `${left}%` }}
                  aria-label={`Comment at ${formatMs(m.timestamp_ms)}`}
                >
                  <HexagonVoterAvatar
                    src={m.avatarUrl ? imageUrlOr(m.avatarUrl) : null}
                    alt=""
                    initials={m.initials ?? "?"}
                    size="xs"
                  />
                  <span className="pointer-events-none invisible absolute bottom-5 left-1/2 z-20 w-44 -translate-x-1/2 opacity-0 transition group-hover/marker:visible group-hover/marker:opacity-100">
                    <span className="block truncate rounded-lg bg-gray-900 px-2.5 py-1.5 text-left text-[11px] leading-snug text-white shadow-xl dark:bg-neutral-800">
                      <span className="font-mono text-[9px] text-teal-300">
                        {formatMs(m.timestamp_ms)}
                      </span>{" "}
                      {m.label}
                    </span>
                  </span>
                </button>
              );
            })}
        </div>

        {/* time labels */}
        <div className="mt-1.5 flex items-center justify-between text-[11px]">
          <span className="font-mono tabular-nums text-dld-violet">
            {formatMs(current * 1000)}
          </span>
          <span className="font-mono tabular-nums text-gray-400">
            {duration > 0 ? formatMs(duration * 1000) : "--:--"}
          </span>
        </div>
      </div>
    </div>
  );
}
