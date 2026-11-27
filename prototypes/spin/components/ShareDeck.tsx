"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Download } from "lucide-react";
import { MiniMark } from "./FlowParts";
import type { DeckCard } from "./useSpinShareCard";
import type { SpinLanding } from "./types";

interface ShareDeckProps {
  cards: DeckCard[];
  landing: SpinLanding;
  loaded: Set<string>;
  /** Caps the card's height so the words under it keep their room on a short window. */
  maxHeightDvh?: number;
  /** The card on show, whenever it changes (or finishes drawing): the share link carries it. */
  onPicked?: (card: DeckCard | null) => void;
}

function fileName(landing: SpinLanding, id: string): string {
  const slug = `${landing.speaker.name}-on-${landing.show.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${slug}-${id}.jpg`;
}

/**
 * Every card a fan can post for a pairing. The chosen one is big and lands
 * crooked, like something slapped on the table; the rest sit under it as
 * thumbnails. A link cannot carry the picture, so the card can be saved and
 * posted by hand anywhere that takes an image. It follows the theme: /spin's
 * arena is dark (it sets `dark` itself), a page's Spin takes the page's.
 */
export function ShareDeck({ cards, landing, loaded, maxHeightDvh = 22, onPicked }: ShareDeckProps) {
  const [picked, setPicked] = useState(cards[0]?.id);
  // A deck that gains a card at the front (the fan's own comment) opens on it.
  const first = cards[0]?.id;
  useEffect(() => setPicked(first), [first]);
  const card = cards.find((c) => c.id === picked) ?? cards[0];
  useEffect(() => {
    onPicked?.(card ?? null);
    // Reported by what the link depends on: which card, and whether it has finished drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.key, card?.src]);
  if (!card) return null;
  const title = `${landing.speaker.name} on ${landing.show.name}`;

  return (
    <div className="flex w-full flex-none flex-col items-center" data-spin-deck>
      <motion.div
        className="relative mx-auto w-full flex-none"
        style={{ maxWidth: `calc(${maxHeightDvh}dvh * 1200 / 630)` }}
        initial={{ opacity: 0, scale: 0.72, rotate: -7, y: 30 }}
        animate={{ opacity: 1, scale: 1, rotate: -1.6, y: 0 }}
        whileHover={{ rotate: 0, scale: 1.015 }}
        transition={{ type: "spring", stiffness: 300, damping: 17, delay: 0.08 }}
        data-spin-share-card={card.src ? "ready" : card.failed ? "failed" : "drawing"}
        data-spin-deck-card={card.id}
      >
        <span
          className="pointer-events-none absolute -inset-3 rounded-[32px] bg-[radial-gradient(ellipse_at_30%_40%,rgba(255,204,95,0.5),transparent_60%),radial-gradient(ellipse_at_72%_60%,rgba(130,107,255,0.6),transparent_62%)] opacity-40 blur-2xl dark:opacity-100"
          aria-hidden
        />
        <div
          className="relative aspect-[1200/630] w-full overflow-hidden rounded-[22px] border border-[rgba(52,34,73,0.12)] bg-[#f6efe6] shadow-[0_24px_50px_-24px_rgba(37,22,51,0.45)] dark:border-white/25 dark:shadow-[0_30px_70px_-20px_rgba(0,0,0,0.9)]"
        >
          <AnimatePresence mode="popLayout" initial={false}>
            {card.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <motion.img
                key={card.id}
                src={card.src}
                alt={`Share card: ${title}`}
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.18 }}
              />
            ) : (
              <motion.div key={`${card.id}-wait`} className={`absolute inset-0 flex items-center justify-center gap-3 ${card.failed ? "" : "animate-pulse"}`}>
                <MiniMark name={landing.speaker.name} url={landing.speaker.imageUrl} loaded={loaded} round size={64} />
                <MiniMark name={landing.show.name} url={landing.show.imageUrl} loaded={loaded} size={64} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {card.src && (
          <a
            href={card.src}
            download={fileName(landing, card.id)}
            aria-label="Save this card"
            className="absolute -bottom-3 -right-3 flex h-10 items-center gap-1.5 rounded-full bg-[#251633] px-3.5 text-[13px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(37,22,51,0.6)] transition hover:scale-105 dark:bg-white dark:text-[#0b0814] dark:shadow-[0_10px_30px_-8px_rgba(0,0,0,0.8)]"
            data-spin-save-card
          >
            <Download className="h-4 w-4" aria-hidden />
            Save
          </a>
        )}
      </motion.div>

      {cards.length > 1 && (
        <div className="-mx-5 mt-5 flex w-[calc(100%+2.5rem)] max-w-none flex-none overflow-x-auto px-5 py-1 [scrollbar-width:none]" role="radiogroup" aria-label="Pick a card" data-spin-deck-thumbs>
          <div className="mx-auto flex w-max gap-2">
          {cards.map((c) => {
            const on = c.id === card.id;
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={c.label}
                title={c.label}
                onClick={() => setPicked(c.id)}
                className={`relative h-[38px] w-[72px] flex-none overflow-hidden rounded-lg border-2 bg-[#f6efe6] transition ${
                  on ? "scale-105 border-[#826bff] dark:border-white" : "border-[rgba(52,34,73,0.12)] opacity-60 hover:opacity-100 dark:border-white/15"
                }`}
                data-spin-deck-thumb={c.id}
              >
                {c.src ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.src} alt="" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <span className={`block h-full w-full ${c.failed ? "" : "animate-pulse bg-black/5 dark:bg-white/10"}`} />
                )}
              </button>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
