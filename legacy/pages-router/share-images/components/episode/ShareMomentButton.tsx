"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link2, Minus, Plus, Scissors } from "lucide-react";
import { useEpisodePlayer } from "../../../../../components/episode/playerContext";
import { useShare } from "@/hooks/useShare";
import { buildMomentPath } from "@/lib/episodes/momentParam";
import { formatMs } from "@/lib/episodes/time";
import { getProxiedImageUrl } from "@/utils/imageProxy";

import { optimizedImageSrc } from "@/utils/imageProxy";
interface ShareMomentButtonProps {
  episode: { id: string; title: string; slug: string };
  podcast: { slug: string; name: string };
  /** Episode/podcast artwork for the rendered quote card. */
  artworkUrl?: string | null;
}

// ── Card themes — dLogos brand palette ───────

type MomentTheme = "purple" | "gold" | "white" | "black";

const THEMES: Record<
  MomentTheme,
  {
    label: string;
    gradient: string;
    accent: string;
    eyebrow: string;
    text: string;
    subtext: string;
    swatch: string;
  }
> = {
  purple: {
    label: "Purple theme",
    gradient: "linear-gradient(135deg, #272630 0%, #3b3170 55%, #5d4fab 100%)",
    accent: "#826bff",
    eyebrow: "#c4b5fd",
    text: "#ffffff",
    subtext: "rgba(255,255,255,0.55)",
    swatch: "#826bff",
  },
  gold: {
    label: "Gold theme",
    gradient: "linear-gradient(135deg, #1a1206 0%, #2a1c08 60%, #3d2a0a 100%)",
    accent: "#ffcc5f",
    eyebrow: "#fcd34d",
    text: "#ffffff",
    subtext: "rgba(255,255,255,0.55)",
    swatch: "#ffcc5f",
  },
  white: {
    label: "White theme",
    gradient: "linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%)",
    accent: "#826bff",
    eyebrow: "#5d4fab",
    text: "#141024",
    subtext: "rgba(0,0,0,0.55)",
    swatch: "#ffffff",
  },
  black: {
    label: "Black theme",
    gradient: "linear-gradient(135deg, #000000 0%, #0c0c0e 60%, #17161c 100%)",
    accent: "#ffffff",
    eyebrow: "#a096ab",
    text: "#ffffff",
    subtext: "rgba(255,255,255,0.5)",
    swatch: "#000000",
  },
};

/**
 * The real 1200×630 og card. Rendered once per open: scaled down it IS the
 * live preview (legacy copy: never captured or uploaded).
 */
function MomentCard({
  cardRef,
  title,
  podcastName,
  seconds,
  artworkUrl,
  theme,
}: {
  cardRef: React.RefObject<HTMLDivElement | null>;
  title: string;
  podcastName: string;
  seconds: number;
  artworkUrl?: string | null;
  theme: MomentTheme;
}) {
  const t = THEMES[theme];
  return (
    <div
      ref={cardRef}
      style={{
        width: 1200,
        height: 630,
        display: "flex",
        background: t.gradient,
        color: t.text,
        fontFamily: "system-ui, -apple-system, sans-serif",
        overflow: "hidden",
      }}
    >
      {artworkUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          // Stays a raw <img>: this card is captured to a canvas, so the element
          // needs `crossOrigin` and a real 420x630 box. Only the SOURCE changes —
          // `getProxiedImageUrl` forwards a 3000x3000 original untouched, the
          // optimizer hands back a 480px-wide same-origin copy.
          src={optimizedImageSrc(getProxiedImageUrl(artworkUrl), 480)}
          alt=""
          crossOrigin="anonymous"
          style={{ width: 420, height: 630, objectFit: "cover", flexShrink: 0 }}
        />
      )}
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 64px",
          minWidth: 0,
        }}
      >
        <p style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: 2, textTransform: "uppercase", color: t.eyebrow }}>
          {podcastName}
        </p>
        <p style={{ margin: "20px 0 0", fontSize: 44, fontWeight: 800, lineHeight: 1.15 }}>
          {title.length > 90 ? `${title.slice(0, 87)}…` : title}
        </p>
        <p style={{ margin: "36px 0 0", fontSize: 64, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: t.accent }}>
          ▶ {formatMs(seconds * 1000)}
        </p>
        <p style={{ margin: "40px 0 0", fontSize: 20, fontWeight: 600, color: t.subtext }}>
          A moment worth hearing · dLogos
        </p>
      </div>
    </div>
  );
}

/** Twelve CSS particles bursting from the copy button. Remounted per burst. */
function ConfettiBurst() {
  const pieces = ["#a78bfa", "#5eead4", "#fbbf24", "#f472b6"];
  return (
    <div data-testid="confetti-burst" className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden>
      <style>{`
        @keyframes momentConfetti {
          0% { transform: translate(0, 0) scale(1) rotate(0deg); opacity: 1; }
          100% { transform: translate(var(--cx), var(--cy)) scale(0.3) rotate(320deg); opacity: 0; }
        }
      `}</style>
      {Array.from({ length: 12 }).map((_, i) => {
        const angle = (i / 12) * Math.PI * 2;
        return (
          <span
            key={i}
            className="absolute left-1/2 top-1/2 h-2 w-2 rounded-[2px]"
            style={{
              background: pieces[i % pieces.length],
              ["--cx" as string]: `${Math.cos(angle) * (46 + (i % 3) * 18)}px`,
              ["--cy" as string]: `${Math.sin(angle) * (34 + (i % 4) * 14)}px`,
              animation: "momentConfetti 700ms ease-out forwards",
            }}
          />
        );
      })}
    </div>
  );
}

/**
 * "Share this moment" — snips the playhead into a ?t= deep-link with a live
 * WYSIWYG card preview, theme swatches, a scrubbable ±15s waveform, and a
 * confetti send-off. All shares route through the useShare chokepoint
 * (contentType "clip"); the card upload is best-effort and never blocks.
 */
export function ShareMomentButton({ episode, podcast, artworkUrl }: ShareMomentButtonProps) {
  const { getCurrentSeconds, onSeek } = useEpisodePlayer();
  const [open, setOpen] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [theme, setTheme] = useState<MomentTheme>("purple");
  const [burstKey, setBurstKey] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  // The MAIN player waveform is the moment selector: while the popover is
  // open, any seek there retunes the moment being shared.
  useEffect(() => {
    if (!open) return;
    return onSeek((s) => setSeconds(Math.max(0, Math.floor(s))));
  }, [open, onSeek]);

  const url = useMemo(() => {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
    return `${origin}${buildMomentPath(podcast.slug, episode.slug, seconds)}`;
  }, [podcast.slug, episode.slug, seconds]);

  const { share, copied } = useShare({
    target: {
      kind: "content",
      contentType: "clip",
      contentId: episode.id,
      title: episode.title,
      url,
    },
    surface: "episode_hero",
    url,
    text: `A moment worth hearing — ${episode.title} (${podcast.name}) @ ${formatMs(seconds * 1000)}`,
  });

  function openAtPlayhead() {
    setSeconds(Math.max(0, Math.floor(getCurrentSeconds())));
    setOpen((o) => !o);
  }

  function retune(next: number) {
    setSeconds(Math.max(0, next));
  }

  /** Confetti after any share. Legacy copy: the browser no longer uploads a card (it is drawn on the server). */
  function afterShare() {
    setBurstKey((k) => k + 1); // confetti every share
  }

  const accent = THEMES[theme].accent;

  return (
    <div className="relative">
      <button
        onClick={openAtPlayhead}
        aria-label="Share this moment"
        aria-expanded={open}
        className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-600 transition-all hover:border-dld-violet/40 hover:text-dld-violet dark:border-dld-white/10 dark:bg-transparent dark:text-gray-400"
      >
        <Scissors className={`h-4 w-4 transition-transform duration-300 ${open ? "-rotate-45 text-dld-violet" : ""}`} />
        <span>Share this moment</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-20 mt-2 w-[300px] origin-top-left animate-in fade-in zoom-in-95 rounded-xl border border-gray-200 bg-white p-4 shadow-xl dark:border-dld-white/10 dark:bg-[#111]">
          <style>{`
            @keyframes momentShimmer {
              0% { transform: translateX(-100%); }
              100% { transform: translateX(220%); }
            }
          `}</style>

          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Your moment</p>
            <div className="flex gap-1.5">
              {(Object.keys(THEMES) as MomentTheme[]).map((key) => (
                <button
                  key={key}
                  aria-label={THEMES[key].label}
                  aria-pressed={theme === key}
                  onClick={() => setTheme(key)}
                  className={`h-5 w-5 rounded-full border transition-transform ${
                    theme === key
                      ? "scale-110 border-dld-violet shadow ring-1 ring-dld-violet/40"
                      : "border-gray-300 opacity-70 hover:opacity-100 dark:border-dld-white/25"
                  }`}
                  style={{ background: THEMES[key].swatch }}
                />
              ))}
            </div>
          </div>

          {/* WYSIWYG — the real og card, scaled. What you see IS the preview
              your friends get. Shimmer re-plays on retune/retheme. */}
          <div
            data-testid="moment-card-preview"
            data-theme={theme}
            className="relative mt-3 h-[141px] w-[268px] overflow-hidden rounded-lg border border-gray-200 dark:border-dld-white/10"
          >
            <div style={{ transform: "scale(0.2233)", transformOrigin: "top left" }}>
              <MomentCard
                cardRef={cardRef}
                title={episode.title}
                podcastName={podcast.name}
                seconds={seconds}
                artworkUrl={artworkUrl}
                theme={theme}
              />
            </div>
            <div key={`${seconds}:${theme}`} className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="absolute inset-y-0 w-1/2"
                style={{
                  background: "linear-gradient(100deg, transparent 10%, rgba(255,255,255,0.14) 50%, transparent 90%)",
                  animation: "momentShimmer 900ms ease-out 1",
                }}
              />
            </div>
          </div>

          {/* Retune from the MAIN player waveform (any seek updates the moment
              live) — ± buttons here are just fine-nudges. */}
          <p className="mt-2 text-center text-[11px] text-gray-400 dark:text-gray-500">
            Scrub the player above to move your moment
          </p>
          <div className="mt-1 flex items-center justify-center gap-3">
            <button
              aria-label="Back 5 seconds"
              onClick={() => retune(seconds - 5)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:text-dld-violet dark:border-dld-white/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[4.5rem] text-center text-xl font-bold tabular-nums" style={{ color: accent }}>
              {formatMs(seconds * 1000)}
            </span>
            <button
              aria-label="Forward 5 seconds"
              onClick={() => retune(seconds + 5)}
              className="flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 text-gray-500 hover:text-dld-violet dark:border-dld-white/10"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative mt-3">
            <button
              aria-label="Copy moment link"
              onClick={() => {
                void share("copy_link");
                afterShare();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-dld-violet px-3 py-2 text-sm font-medium text-white transition-transform hover:bg-dld-violet/90 active:scale-95"
            >
              <Link2 className="h-4 w-4" />
              {copied ? "Clipped! ✓" : "Copy moment link"}
            </button>
            {burstKey > 0 && <ConfettiBurst key={burstKey} />}
          </div>
          <div className="mt-2 flex justify-center gap-2">
            <button
              onClick={() => {
                void share("x");
                afterShare();
              }}
              className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-400"
            >
              Post on X
            </button>
            <button
              onClick={() => {
                void share("whatsapp");
                afterShare();
              }}
              className="rounded-md border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:text-dld-violet dark:border-dld-white/10 dark:text-gray-400"
            >
              WhatsApp
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
