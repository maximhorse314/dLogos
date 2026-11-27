"use client";

import { useEffect, useMemo, useState } from "react";
import { Link2, Minus, Plus } from "lucide-react";
import { useShare } from "@/hooks/useShare";
import { buildMomentPath } from "@/lib/episodes/momentParam";
import { formatMs } from "@/lib/episodes/time";
import { ShareImageCarousel } from "@/app/_shared/share/ShareImageCarousel";
import { onSeek } from "./player";

/**
 * The "Share this moment" popover — the body of
 * `components/episode/ShareMomentButton.tsx`, loaded on first open by
 * `ShareMoment.tsx` (the card renderer and `useShare` never ship with the
 * page). The player is the page's store (`player.ts`), not a context;
 * everything else is the original: a live WYSIWYG card, ±5 s nudges, retune
 * from the main waveform, confetti.
 *
 * The card is the registry's `episode.moment` image for the moment, in the one
 * share carousel: the stored file the shared `?t=` link unfurls to, drawn on the
 * server when it is missing (the skeleton until then). The moment it shows waits
 * for the scrubbing to settle, so a scrub does not ask for every second it
 * passes. Nothing is drawn or uploaded in the browser.
 */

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

/** How long the moment must hold still before its card is asked for. */
const SETTLE_MS = 600;

export default function MomentPopover({
  episode,
  podcast,
  startSeconds,
}: {
  episode: { id: string; title: string; slug: string };
  podcast: { slug: string; name: string };
  /** The playhead when the popover opened. */
  startSeconds: number;
}) {
  const [seconds, setSeconds] = useState(startSeconds);
  const [burstKey, setBurstKey] = useState(0);
  const [cardSeconds, setCardSeconds] = useState(startSeconds);
  useEffect(() => {
    const timer = setTimeout(() => setCardSeconds(seconds), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [seconds]);

  // The MAIN player waveform is the moment selector: while the popover is
  // open, any seek there retunes the moment being shared.
  useEffect(() => onSeek((s) => setSeconds(Math.max(0, Math.floor(s)))), []);

  // Shares carry the CANONICAL path (`buildMomentPath`).
  const url = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
    return `${origin}${buildMomentPath(podcast.slug, episode.slug, seconds)}`;
  }, [podcast.slug, episode.slug, seconds]);

  const { share, copied } = useShare({
    target: { kind: "content", contentType: "clip", contentId: episode.id, title: episode.title, url },
    surface: "episode_hero",
    url,
    text: `A moment worth hearing — ${episode.title} (${podcast.name}) @ ${formatMs(seconds * 1000)}`,
  });

  const retune = (next: number) => setSeconds(Math.max(0, next));

  function afterShare() {
    setBurstKey((k) => k + 1);
  }

  return (
    <div className="absolute left-0 top-full z-20 mt-2 w-[300px] origin-top-left animate-in fade-in zoom-in-95 rounded-xl border border-gray-200 bg-white p-4 shadow-xl dark:border-dld-white/10 dark:bg-[#111]">
      <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Your moment</p>

      {/* The moment's stored card: what the shared link unfurls to. */}
      <div data-testid="moment-card-preview" className="mt-3 w-[268px]">
        <ShareImageCarousel
          key={cardSeconds}
          slides={[
            {
              key: `moment-${cardSeconds}`,
              request: { ref: { page: "episode", ids: { podcast: podcast.slug, episode: episode.slug } }, image: "episode.moment", param: String(cardSeconds) },
              alt: `Share card for ${episode.title} at ${formatMs(cardSeconds * 1000)}`,
            },
          ]}
          sizes="268px"
        />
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
        <span className="min-w-[4.5rem] text-center text-xl font-bold tabular-nums text-dld-violet">{formatMs(seconds * 1000)}</span>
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
  );
}
