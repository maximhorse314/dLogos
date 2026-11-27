import { ArrowLeft, Share2, Star } from "lucide-react";
import { HoverTip } from "../../primitives/HoverTip";
import { BackLink } from "./islands/BackLink";
import s from "./SectionNav.module.css";

/**
 * THE ENTITY PAGES' SECTION NAV — the server copy of
 * `components/podcast/v3/V3SectionNav.tsx`, which the Pages podcast page and
 * the Pages speaker profile both mount (with different labels). Pills are
 * anchors to the canonical section ids ("Overview" is the hero); which one is
 * active, centring it and the scroll-progress bar are `PageEffects`' job
 * (`data-active`, `data-nav-progress="scroll"`), so both pill styles are
 * `data-[active=…]` variants.
 *
 * The page passes what differs: its pills, where Back goes, its favourite star
 * (usually a Suspense over the viewer's read, so only the star waits) and its
 * share control's `data-*`, and for an admin the Admin Hub button where the
 * original has its pencil + hub (no pencil here: finalization F3).
 */

const ICON_BUTTON =
  "shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors";
const DIVIDER = "shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1";

type SectionNavBodyProps = {
  pills: { id: string; label: string }[];
  star?: React.ReactNode;
  shareAttrs: Record<string, string>;
  shareLabel: string;
  /** The page's `AdminHub` island (it decides client-side whether to show anything). */
  admin?: React.ReactNode;
};

type SectionNavFrameProps = {
  /** A canonical site path (`SiteLink` routes it to the App Router twin when there is one). */
  backHref: string;
  backLabel: string;
  children: React.ReactNode;
};

export function SectionNav({ backHref, backLabel, ...body }: SectionNavBodyProps & Omit<SectionNavFrameProps, "children">) {
  return (
    <SectionNavFrame backHref={backHref} backLabel={backLabel}>
      <SectionNavBody {...body} />
    </SectionNavFrame>
  );
}

/** The bar, the back link and the progress line: static, so a page can render it before its data
 *  and stream the body (`SectionNavBody`, one flex item: `SECTION_NAV_BODY`) into it. */
export function SectionNavFrame({ backHref, backLabel, children }: SectionNavFrameProps) {
  return (
    <div
      data-section-nav
      className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-[var(--shell-top,0px)] z-30 bg-white shadow-sm dark:shadow-none dark:bg-[#0d0718] max-md:border-t max-md:border-gray-200 max-md:dark:border-dld-violet/10 md:border-b md:border-gray-200 md:dark:border-dld-violet/10"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-[var(--tab-bar-h,env(safe-area-inset-bottom))] md:pb-0">
        <div className="flex items-center gap-1 py-2">
          <HoverTip label={backLabel} side="bottom" className="shrink-0">
            <BackLink href={backHref} className={ICON_BUTTON} aria-label={backLabel}>
              <ArrowLeft className="w-4 h-4" />
            </BackLink>
          </HoverTip>
          <div className={DIVIDER} />
          {children}
        </div>
        {/* Scroll position of the page, set by PageEffects. */}
        <div className="hidden md:block h-0.5 bg-gray-200 dark:bg-dld-violet/10 rounded-full overflow-hidden">
          <div
            data-nav-progress="scroll"
            className="h-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/60 transition-all duration-300 ease-out rounded-full"
            style={{ width: "0%" }}
          />
        </div>
      </div>
    </div>
  );
}

/** The body's box in the frame's row (its skeleton uses it too). */
export const SECTION_NAV_BODY = "flex flex-1 items-center gap-1 min-w-0";

export function SectionNavBody({ pills, star, shareAttrs, shareLabel, admin, ...rest }: SectionNavBodyProps & Record<`data-${string}`, string>) {
  return (
    <div className={SECTION_NAV_BODY} {...rest}>
      <div
        data-nav-scroller
        className="flex-1 flex items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] min-w-0"
      >
        {/* `PageEffects` sets `data-active` and `hidden` on the pills, possibly before their region hydrates. */}
        {pills.map((pill, i) => (
          <a key={pill.id} href={`#${pill.id}`} data-nav-section={pill.id} data-active={i === 0 ? "true" : "false"} className={s.pill} suppressHydrationWarning>
            {pill.label}
          </a>
        ))}
      </div>

      <div className={DIVIDER} />
      {star}
      <HoverTip label={shareLabel} side="bottom" className="shrink-0">
        <button type="button" {...shareAttrs} className={ICON_BUTTON} aria-label={shareLabel}>
          <Share2 className="w-4 h-4" />
        </button>
      </HoverTip>
      {/* empty:hidden — the hub island renders nothing for most readers. */}
      {admin && <span className="empty:hidden">{admin}</span>}
    </div>
  );
}

/** The nav's favourite star: gold when favourited. `attrs` is the page's delegated toggle action. */
export function NavStar({
  attrs,
  favorited,
  label,
  unlabel,
}: {
  attrs: Record<string, string>;
  favorited: boolean;
  label: string;
  unlabel: string;
}) {
  return (
    <HoverTip label={favorited ? unlabel : label} side="bottom" className="shrink-0">
      <button
        type="button"
        {...attrs}
        className={`shrink-0 p-1.5 rounded-lg transition-colors disabled:opacity-50 data-[pending=true]:opacity-50 ${
          favorited ? "text-dld-goldInk" : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
        }`}
        aria-label={favorited ? unlabel : label}
        aria-pressed={favorited}
      >
        <Star className="w-4 h-4" fill={favorited ? "currentColor" : "none"} />
      </button>
    </HoverTip>
  );
}
