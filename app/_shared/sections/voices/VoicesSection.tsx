import { SwapRegion } from "../../islands/SwapRegion";
import { SectionShell } from "../../primitives/SectionShell";
import { readIntParam, readParam, type UrlState } from "../../lib/urlState";
import { VoicesBody } from "./VoicesBody";
import { MAX_PAGE, VOICES_TABS } from "./state";
import type { VoicesDisplay, VoicesSubject, VoicesTab } from "./types";
import type { VoicesPageData } from "./load";

/**
 * THE SHARED EMBEDDED-MEDIA SECTION — the server copy of
 * `components/podcast/v2/CommunityHighlightsV2.tsx` (header, pills, masonry,
 * Show more / Show less), keyed by subject so the podcast page (`show_on_podcast`), the
 * nomination page (`show_on_nomination` + nominee) and later the speaker /
 * fan profile (`show_on_speaker`) render one implementation.
 *
 * What the PAGE decides and passes in: the subject, its canonical section id
 * (URL params) and DOM anchor, title/subtitle overrides, the frame classes its
 * layout uses, the page size from its limits registry, what to show when the
 * subject has nothing approved, and — the one moving part — its own bound swap
 * action (`sectionActions.tsx`), which re-derives the page's gates before
 * rendering `VoicesBody` for a new state. Admin controls are not rendered
 * (Admin Hub); "Submit Highlight" opens the page's dialog (`submitAttrs`) or,
 * until a page has one, links to `submitHref` (finalization F6).
 *
 * The legacy pages wrap their media in `HighlightsCollapsible` (a 600px clip,
 * a fade and its own "Show more / Show less" pill). Dropped here: it stacked a
 * second pill under the paging one, so the body pages like every other section
 * (`ShowMoreLess`: Show less back to page 1, Show more to the next page).
 */

const VOICES_URL_KEYS = ["tab", "page"] as const;
const DEFAULT_TITLE = "Community Highlights";
const DEFAULT_SUBTITLE = "Clips and posts from the community";
const SUBMIT_CLASS =
  "px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95";

export interface VoicesSectionProps {
  subject: VoicesSubject;
  url: UrlState;
  /** Canonical section id: the URL param prefix, and the DOM id unless `anchorId` says otherwise. */
  sectionId: string;
  anchorId?: string;
  title?: string | null;
  subtitle?: string | null;
  /** Where "Submit Highlight" goes; omitted → no button. */
  submitHref?: string | null;
  /** `data-*` for a page whose `ActionHost` opens the submit dialog in place (F6): the button
   *  is a `<button>` carrying them, and `submitHref` is ignored. */
  submitAttrs?: Record<string, string>;
  pageSize: number;
  /** The page's frame around the section (`SectionShell` `className`) and its inner container. */
  frameClassName?: string;
  /** The header's chevron collapse (`V3SectionHeader`'s default on the podcast page). */
  collapsible?: boolean;
  innerClassName?: string;
  /** Rendered inside the shell when the subject has nothing approved; omitted → the section renders nothing. */
  emptyState?: React.ReactNode;
  /** The page's bound swap action for this section (`SwapRegion`'s `action`). */
  action: (state: string) => Promise<React.ReactNode>;
  /** The calling route's timing keyword. */
  logPage: string;
  /** The filter row and empty states (`VoicesDisplay`); the page's swap action passes the same. */
  display?: VoicesDisplay;
  /** Read through the content-tier cache and render the default state; a URL naming another
   *  state (`?<sectionId>_tab=` / `_page=`) is applied by `SwapRegion` on hydration. */
  cached?: boolean;
  /** The default state's page (All, page 1), already read by the caller (the nomination page's
   *  section pages statement); the body then reads nothing for it. */
  data?: VoicesPageData;
}

export async function VoicesSection({
  subject,
  url,
  sectionId,
  anchorId,
  title,
  subtitle,
  submitHref,
  submitAttrs,
  pageSize,
  frameClassName,
  collapsible = false,
  innerClassName,
  emptyState,
  action,
  logPage,
  display,
  cached = false,
  data,
}: VoicesSectionProps) {
  const tabParam = readParam(url, sectionId, "tab");
  const tab: VoicesTab = VOICES_TABS.includes(tabParam as VoicesTab) ? (tabParam as VoicesTab) : "all";
  const page = Math.min(MAX_PAGE, readIntParam(url, sectionId, "page", 1));
  const body = await VoicesBody({ subject, url, sectionId, tab, page, pageSize, logPage, display, cached, data: tab === "all" && page === 1 ? data : undefined });

  if (!body && !emptyState) return null;

  const submit = submitAttrs ? (
    <button type="button" {...submitAttrs} className={SUBMIT_CLASS}>
      Submit Highlight
    </button>
  ) : submitHref ? (
    <a href={submitHref} className={SUBMIT_CLASS}>
      Submit Highlight
    </a>
  ) : undefined;

  return (
    <SectionShell
      id={anchorId ?? sectionId}
      title={title ?? DEFAULT_TITLE}
      subtitle={subtitle ?? DEFAULT_SUBTITLE}
      stuckTitle="default"
      headerRight={submit}
      collapsible={collapsible}
      className={frameClassName}
      innerClassName={innerClassName}
    >
      {body ? (
        <SwapRegion action={action} urlState={cached ? { section: sectionId, keys: VOICES_URL_KEYS } : undefined}>
          {body}
        </SwapRegion>
      ) : (
        emptyState
      )}
    </SectionShell>
  );
}
