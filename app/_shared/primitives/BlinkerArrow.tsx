import s from "./BlinkerArrow.module.css";

/**
 * Server copy of the canonical `BlinkerArrow` (horizontal, gold — the only
 * variant this page uses), same DOM and look. The canonical draws four full
 * lucide SVGs and a long inline mask style per arrow; here each chevron is a
 * `<use>` of the one `#blinker-chevron` symbol (`ChevronSymbol`, rendered once
 * with the page) and the mask lives in a module class — a card with an arrow
 * drops from ~2.2 kB to ~0.4 kB, paid twice (HTML + RSC payload).
 */

const SIZE = { sm: "w-4 h-4", md: "w-6 h-6", lg: "w-8 h-8" } as const;
const OVERLAP = { sm: "-ml-2.5", md: "-ml-4", lg: "-ml-5" } as const;

function Chevron({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <use href="#blinker-chevron" />
    </svg>
  );
}

export function BlinkerArrow({ size = "lg", duration = 5000 }: { size?: keyof typeof SIZE; duration?: number }) {
  return (
    <div className={s.root} style={{ "--swoosh-duration": `${duration}ms` } as React.CSSProperties}>
      <Chevron className={`${SIZE[size]} ${s.muted}`} />
      <Chevron className={`${SIZE[size]} ${OVERLAP[size]} ${s.muted}`} />
      <div className={s.swoosh}>
        <div className={s.band}>
          <div className={s.bandInner}>
            <Chevron className={`${SIZE[size]} ${s.bright}`} />
            <Chevron className={`${SIZE[size]} ${OVERLAP[size]} ${s.bright}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** lucide `ChevronRight`, defined once per page for every `BlinkerArrow`. */
export function ChevronSymbol() {
  return (
    <symbol id="blinker-chevron" viewBox="0 0 24 24">
      <path d="m9 18 6-6-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </symbol>
  );
}
