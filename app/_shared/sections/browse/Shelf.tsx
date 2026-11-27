import { ChevronLeft, ChevronRight } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import { Bone, TextBone } from "../../primitives/SectionSkeleton";
import { textLines } from "../../lib/textLines";

/**
 * A horizontal scrollable section: head row (title · meta · ‹ ›) over a
 * snap-scrolling rail — `components/explore-delphi/Shelf.tsx` as a Server
 * Component. The arrows are plain buttons tagged for the page's `ActionHost`
 * (`data-carousel-step` on a `data-carousel-viewport` track scrolls by most of
 * the viewport, the Pages shelf's own step); swipe/trackpad need nothing.
 */
export function Shelf({ title, meta, children }: { title: string; meta?: string; children: React.ReactNode }) {
  return (
    <section className={s.section} data-carousel>
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>{title}</h2>
        {meta ? <span className={s.sectionMeta}>{meta}</span> : null}
        <div className={s.railBtns}>
          <button type="button" className={s.railBtn} aria-label={`Scroll ${title} back`} data-carousel-step="-1">
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button type="button" className={s.railBtn} aria-label={`Scroll ${title} forward`} data-carousel-step="1">
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className={s.railScroller} data-carousel-track data-carousel-viewport>
        {children}
      </div>
    </section>
  );
}

/** A rail card's box (px) for the skeletons: its width, and the height a rail of them stretches to. */
export type ShelfCard = { width: number; height: number };

/** One shelf of a rails skeleton (`railsFit.tsx`): its visibility (`--sk-d-<id>`) and card height
 *  (`--sk-h-<id>`) are variables the page's rails fit writes, `shown` and `card` their defaults. */
export type ShelfSlot = { id: string; shown: boolean };

/** A shelf while its read streams: the same section and head row (a title in the title's own
 *  type, the two arrows) and a rail of card bones (clipped like the real one). */
export function ShelfSkeleton({ card, slot, cards = 8 }: { card: ShelfCard; slot: ShelfSlot; cards?: number }) {
  const height = `calc(var(--sk-h-${slot.id},${card.height}) * 1px)`;
  return (
    <section className={s.section} aria-hidden="true" style={{ display: `var(--sk-d-${slot.id},${slot.shown ? "block" : "none"})` }}>
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>
          <TextBone text="Up-and-coming podcasts" />
        </h2>
        {/* The arrows themselves (inert): their baseline sets the head row's height. */}
        <div className={s.railBtns}>
          <span className={s.railBtn}>
            <ChevronLeft size={16} aria-hidden="true" />
          </span>
          <span className={s.railBtn}>
            <ChevronRight size={16} aria-hidden="true" />
          </span>
        </div>
      </div>
      <div className={s.railScroller} style={{ overflow: "hidden" }}>
        {Array.from({ length: cards }).map((_, i) => (
          <Bone key={i} className="flex-none rounded-2xl" style={{ width: card.width, height }} />
        ))}
      </div>
    </section>
  );
}

/** The rail cards' boxes, measured (2026-10-15, Chromium): a show or a person with a two-line name
 *  and both fact lines (a rail stretches to its tallest card); `short` has a one-line name,
 *  `oneLine` a one-line name and one fact. */
export const SHELF_CARD = {
  nomination: { width: 236, height: 323.75 },
  podcast: { width: 208, height: 220.5 },
  podcastShort: { width: 208, height: 201 },
  speaker: { width: 168, height: 218.5 },
  speakerShort: { width: 168, height: 199 },
  speakerOneLine: { width: 168, height: 175.25 },
  question: { width: 300, height: 173.16 },
} as const satisfies Record<string, ShelfCard>;

/** A show's or a person's rail card: the mark and padding, then the name (two lines at most, in
 *  its box's width) and the fact lines under it (measured 2026-10-15). */
const RAIL_CARD = {
  podcast: { base: 134, nameWidth: 176 },
  speaker: { base: 132, nameWidth: 140 },
} as const;
const NAME_LINE = 19.5;
const FACT_LINE = 23.75;
const NAME_TYPE = { px: 15, font: "author" } as const;

/** One show's or person's rail card height, from its name and its number of fact lines. */
export function railCardHeight(kind: keyof typeof RAIL_CARD, name: string, facts: number): number {
  const { base, nameWidth } = RAIL_CARD[kind];
  return base + NAME_LINE * Math.min(2, textLines(name, nameWidth, NAME_TYPE)) + FACT_LINE * facts;
}
