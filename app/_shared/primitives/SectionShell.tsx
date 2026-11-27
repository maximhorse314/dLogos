import { ChevronRight } from "lucide-react";
import { cn } from "@/utils/utils";
import styles from "./SectionShell.module.css";

/**
 * A section's own frame + its sticky header — the server copy of
 * `V3SectionHeader` (`components/podcast/v3/V3SectionHeader.tsx`) wrapped in the
 * `pt-10 sm:pt-16` hairline every nomination section component draws itself.
 *
 * ## Stuck state without per-section JS
 *
 * The original gives every header a scroll listener and three `useState`s to know
 * when it has pinned. Here the markup carries `data-sticky-*` hooks and ONE
 * page-level island (`islands/PageEffects.tsx`) sets `data-stuck="true"` on the
 * pinned row; every stuck style is a `group-data-[stuck=true]/hdr:` variant, so
 * the visuals are pure CSS and there is still exactly one listener on the page.
 *
 * ## Collapsible (Sponsors only)
 *
 * The chevron toggle is a hidden checkbox (`peer`) and a `<label>`; checked means
 * collapsed. No JS.
 */

/**
 * The header's long utility strings live in `SectionShell.module.css` now.
 *
 * They were the page's most expensive repeated classNames — the sticky row 301
 * chars x12 uses, the title 190 x9, the subtitle 148 x10 — and a server-rendered
 * element pays its class string TWICE, once in the HTML and once in the RSC
 * flight payload. The declarations are unchanged (`@apply` of the same
 * utilities), so nothing about the rendering moves.
 *
 * `TITLE_CLASS` is still exported as a string: sections that compose it through
 * `cn()` need tailwind-merge to see the individual utilities, which it cannot do
 * through a module class.
 */
export const TITLE_CLASS =
  "font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]";

/** Stuck title size. `editable` is what every section rendered through
 *  `EditableSectionHeading` shrinks to; `default` is V3SectionHeader's own. */
const STUCK_TITLE = {
  editable: styles.stuckEditable,
  default: styles.stuckDefault,
} as const;

export function SectionShell({
  id,
  title,
  titleNode,
  subtitle,
  badge,
  headerRight,
  stuckTitle = "editable",
  collapsible = false,
  className,
  innerClassName,
  deferPaint = true,
  intrinsicSize = "auto 600px",
  children,
}: {
  /** Anchor id on the section element, only where the original has one. */
  id?: string;
  title: string;
  /** Extra inline content after the <h2> (e.g. Catalysts' info icon). */
  titleNode?: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  headerRight?: React.ReactNode;
  stuckTitle?: keyof typeof STUCK_TITLE;
  collapsible?: boolean;
  /** Replaces the default frame classes (e.g. Related's `space-y-12`). */
  className?: string;
  /** A container inside the frame (the podcast page's `max-w-6xl mx-auto px-4 …`),
   *  so a full-bleed border can hold a constrained header + body. */
  innerClassName?: string;
  deferPaint?: boolean;
  intrinsicSize?: string;
  children: React.ReactNode;
}) {
  const toggleId = collapsible ? `collapse-${id ?? title.toLowerCase().replace(/\W+/g, "-")}` : undefined;

  const heading = (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <h2 className={`${styles.title} ${STUCK_TITLE[stuckTitle]}${collapsible ? ` ${styles.titleCollapsible}` : ""}`}>
          {title}
        </h2>
        {titleNode}
        {badge}
      </div>
      {/* An editable section's subtitle is a node even when empty, so the
          canonical header always mounts this wrapper (and its mt-1.5). */}
      {(subtitle || stuckTitle === "editable") && (
        <div className={styles.subtitle}>
          {typeof subtitle === "string" && stuckTitle === "editable" ? (
            <div className={styles.subtitleInner}>{subtitle}</div>
          ) : (
            subtitle
          )}
        </div>
      )}
    </div>
  );

  return (
    <section
      id={id}
      className={cn("pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10", className)}
      style={deferPaint ? { contentVisibility: "auto", containIntrinsicSize: intrinsicSize } : undefined}
    >
      <div className={cn(styles.anchorGuard, innerClassName)} data-sticky-section>
        {toggleId && <input id={toggleId} type="checkbox" className="section-collapse sr-only" aria-label={`Collapse ${title}`} />}
        <div data-sticky-sentinel className="absolute top-0 h-px w-full pointer-events-none" aria-hidden />
        <div
          data-sticky-row
          className={`group/hdr ${styles.stickyRow}`}
        >
          <div className={styles.headerRow}>
            {toggleId ? (
              <label htmlFor={toggleId} className={`group/toggle ${styles.toggleLabel}`}>
                <ChevronRight className={styles.chevron} />
                {heading}
              </label>
            ) : (
              <div className={styles.headingWrap}>{heading}</div>
            )}
            {headerRight && (
              <div className={styles.headerRight}>
                {headerRight}
              </div>
            )}
          </div>
          {headerRight && (
            <div className={cn(styles.headerRightMobile, collapsible && "pl-[30px]")}>
              {headerRight}
            </div>
          )}
        </div>
        <div data-sticky-spacer aria-hidden />
        {collapsible ? <div className="[.section-collapse:checked~&]:hidden">{children}</div> : children}
      </div>
    </section>
  );
}

/** The canonical "show more / show less" pill, shared by every section that
 *  pages or reveals (Voices, Catalysts, Shape, Supporters, Context). A module
 *  class rather than the 250-char utility string it used to be. */
export const PILL_BUTTON_CLASS = styles.pill;
