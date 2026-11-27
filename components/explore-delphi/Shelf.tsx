import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import s from "./explore.module.css";

/**
 * A horizontal scrollable section: head row (title · meta · ‹ ›) over a
 * snap-scrolling rail. Scroll buttons move by most of a viewport-width; the
 * browser clamps at the ends, so no boundary state to track.
 */
export function Shelf({
  title,
  meta,
  children,
}: {
  title: string;
  meta?: string;
  children: React.ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section className={s.section}>
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>{title}</h2>
        {meta ? <span className={s.sectionMeta}>{meta}</span> : null}
        <div className={s.railBtns}>
          <button
            type="button"
            className={s.railBtn}
            aria-label={`Scroll ${title} back`}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={s.railBtn}
            aria-label={`Scroll ${title} forward`}
            onClick={() => scroll(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={scrollerRef} className={s.railScroller}>
        {children}
      </div>
    </section>
  );
}
