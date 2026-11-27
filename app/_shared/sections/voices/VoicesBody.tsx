import { Plus } from "lucide-react";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { SwapTabs } from "../../islands/SwapTabs";
import { CardsSkeleton } from "../../primitives/SectionSkeleton";
import { OverflowProbe } from "../../islands/OverflowProbe";
import { ShowMoreLess, type PagerControl } from "../../primitives/ShowMoreLess";
import { PILL_LABEL_CLASS, PILL_TAB_CLASS, PILL_TABS_LIST_CLASS } from "../../primitives/pillTabs";
import { swap, swapCurrent } from "../../primitives/delegated";
import { hrefWith, paramPatch, type UrlState } from "../../lib/urlState";
import { LinkCard, MediaCard } from "./cards";
import { loadVoicesPage, loadVoicesPageCached, pairSlugsOf, type VoicesMedia, type VoicesPageData } from "./load";
import { EVERY_PLATFORM, PLATFORM_ICON, PLATFORM_LABELS, VOICES_TABS, platformOf } from "./state";
import type { VoicesDisplay, VoicesPlatform, VoicesSubject, VoicesTab } from "./types";

/**
 * The section's body for ONE `{ tab, page }` — the server copy of
 * `CommunityHighlightsV2`'s content (filter pills + `MediaGridBase` masonry +
 * "Show more"), with the nomination section's link handling. Rendered with the
 * page for the initial state and by the page's swap action for every pill tap
 * or Show more, so the rows have one implementation.
 *
 * One statement for `page × pageSize` rows (`loadVoicesPage`): the subject's
 * `media` and `link` rows as one list, media first, with each kind's total;
 * under "Others", the links alone as a second list in the same statement.
 * - **All** pages through one list, media first and links after
 *   (`pageSliceCombined`'s order): links appear once every media row is shown,
 *   so Show more never pushes a link card back down.
 * - **A platform pill** filters the loaded media, as the original's client-side
 *   filter does; it keeps the page.
 * - **Others** is the links on their own, in the nomination section's two-column
 *   grid, paged by the same page number.
 * A media row whose URL no platform claims renders as a link card, after the
 * embeds (`MediaGridBase`'s `extraItems` order).
 */

const LIST_CLASS = "flex h-auto gap-1 rounded-lg border-0 bg-gray-100 p-1 text-inherit dark:bg-gray-800 w-fit flex-wrap justify-start";
const TAB_CLASS =
  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors data-[state=active]:bg-white dark:data-[state=active]:bg-gray-950 data-[state=active]:text-gray-900 dark:data-[state=active]:text-white data-[state=active]:shadow-sm data-[state=inactive]:text-gray-600 dark:data-[state=inactive]:text-gray-400 data-[state=inactive]:hover:text-gray-900 dark:data-[state=inactive]:hover:text-white";

/** `filters: "every"` — the nomination section's round pills (the shared `pillTabs` look): words
 *  for All / Others, the brand mark for a platform (the name stays for screen readers and on hover).
 *  The label carries the pill's size, so one trigger class serves both. */
function everyPillLabel(tab: VoicesTab): React.ReactNode {
  const icon = PLATFORM_ICON[tab as VoicesPlatform];
  if (!icon) return <span className={PILL_LABEL_CLASS}>{PLATFORM_LABELS[tab]}</span>;
  return (
    <span title={PLATFORM_LABELS[tab]} className="flex h-9 w-9 items-center justify-center rounded-full [[data-state=inactive]>&]:hover:bg-gray-100 dark:[[data-state=inactive]>&]:hover:bg-white/5">
      {/* The atoms paint a gold gradient as a fill attribute; fill-current re-inks them to the pill's colour. */}
      <Icon variant={icon} className="h-4 w-4 [&_path]:fill-current" aria-hidden="true" />
      <span className="sr-only">{PLATFORM_LABELS[tab]}</span>
    </span>
  );
}

/**
 * The empty state, for the whole section or one platform filter (`filters: "every"`). The + is
 * the same submit door as "Submit Highlight" in the header, put where the eye already is.
 */
function EmptyBox({ message, addAttrs }: { message: string; addAttrs?: Record<string, string> }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-6 py-8 text-center dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
      {addAttrs && (
        <button
          type="button"
          {...addAttrs}
          aria-label="Submit a post"
          title="Submit a post"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-dld-violet text-white shadow-sm transition-transform duration-200 hover:scale-105 active:scale-95"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}
      <p className="max-w-md font-dm-sans text-gray-500 dark:text-gray-400">{message}</p>
    </div>
  );
}

export interface VoicesBodyProps {
  subject: VoicesSubject;
  url: UrlState;
  /** The canonical section id — the URL param prefix (`?<id>_tab=`, `?<id>_page=`). */
  sectionId: string;
  tab: VoicesTab;
  page: number;
  pageSize: number;
  /** The calling route's timing keyword. */
  logPage: string;
  /** The filter row and empty states (`VoicesDisplay`); omitted → the podcast page's. */
  display?: VoicesDisplay;
  /** Read through the content-tier cache (`load.ts`), for a section that lands in a saved page. */
  cached?: boolean;
  /** The page, already read by the caller (the nomination page's swap, in its one statement); the body then reads nothing. */
  data?: VoicesPageData;
}

function Masonry({ media, embeds, links }: { media: VoicesMedia; embeds: PodcastEmbeddedMedia[]; links: PodcastEmbeddedMedia[] }) {
  return (
    <div className="w-full">
      <div className="columns-1 md:columns-2 tweet-container" style={{ columnGap: "1.5rem" }}>
        {embeds.map((item) => (
          <div key={item.id} className="break-inside-avoid w-full" style={{ marginBottom: "1.5rem" }}>
            <MediaCard item={item} tweets={media.tweets} reddit={media.reddit} />
          </div>
        ))}
        {links.map((item) => (
          <div key={item.id} className="break-inside-avoid w-full" style={{ marginBottom: "1.5rem" }}>
            <LinkCard url={item.asset_url} description={item.description ?? undefined} />
          </div>
        ))}
      </div>
    </div>
  );
}

export async function VoicesBody({ subject, url, sectionId, tab, page, pageSize, logPage, display, cached = false, data }: VoicesBodyProps) {
  const shown = page * pageSize;
  const { surface, podcastId, profileId } = subject;
  const { media, links } = data ?? (await (cached ? loadVoicesPageCached : loadVoicesPage)(surface, podcastId, profileId, pairSlugsOf(subject), shown, tab === "others", logPage));
  const every = display?.filters === "every";
  if (media.rows.length === 0 && links.rows.length === 0 && !every) return null;

  const platforms = new Set(media.rows.map(platformOf).filter((p): p is VoicesPlatform => p !== null));
  const hasLinks = links.total > 0;
  const pills: VoicesTab[] = every
    ? // Every platform in the original's order, then any other kind present (a direct video), then Others.
      [
        "all",
        ...EVERY_PLATFORM,
        ...VOICES_TABS.filter((t) => platforms.has(t as VoicesPlatform) && !EVERY_PLATFORM.includes(t as VoicesPlatform)),
        ...(hasLinks ? (["others"] as const) : []),
      ]
    : VOICES_TABS.filter((t) => t === "all" || (t === "others" ? hasLinks : platforms.has(t as VoicesPlatform)));
  // A strip only when there is more than one kind to choose between (always, offering every platform).
  const showFilters = every || platforms.size + (hasLinks ? 1 : 0) >= 2;
  const active: VoicesTab = pills.includes(tab) ? tab : "all";

  // Recognised embeds first, then everything that renders as a link card.
  const embeds = media.rows.filter((r) => platformOf(r) !== null);
  const unrecognised = media.rows.filter((r) => platformOf(r) === null);

  let body: React.ReactNode;
  let hasMore: boolean;
  if (active === "others") {
    body = (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {links.rows.map((item) => (
          <LinkCard key={item.id} url={item.asset_url} description={item.description ?? undefined} />
        ))}
      </div>
    );
    hasMore = links.total > shown;
  } else if (active === "all") {
    // Links fill the slots the media list leaves once it has run out.
    const linkSlots = Math.max(0, shown - media.total);
    body = <Masonry media={media} embeds={embeds} links={[...unrecognised, ...links.rows.slice(0, linkSlots)]} />;
    hasMore = media.total + links.total > shown;
  } else {
    body = <Masonry media={media} embeds={embeds.filter((r) => platformOf(r) === active)} links={[]} />;
    hasMore = media.total > shown;
  }

  // Offering every platform, an empty list is an invitation, never a blank.
  if (every) {
    const label = PLATFORM_LABELS[active];
    const shownRows =
      active === "others" ? links.rows.length : active === "all" ? media.rows.length + links.rows.length : embeds.filter((r) => platformOf(r) === active).length;
    if (shownRows === 0) {
      body = (
        <EmptyBox
          addAttrs={display?.addAttrs}
          message={
            active === "all"
              ? (display?.emptyMessage ?? "No voices yet. Submit a tweet, video, or post to be the first.")
              : active !== "others" && media.total > shown
                ? `No ${label} posts in the ones loaded so far.`
                : `No ${label} posts here yet. Add the first one.`
          }
        />
      );
    }
  }

  const tabParam = active === "all" ? null : active;
  const nextPage = page + 1;
  const clipId = `${sectionId}-clip`;
  const nextControl: PagerControl | null = hasMore
    ? {
        href: hrefWith(url, sectionId, { tab: tabParam, page: nextPage }),
        attrs: swap({ tab: active, page: nextPage }, { kind: "more", href: paramPatch(sectionId, { tab: tabParam, page: nextPage }) }),
      }
    : null;

  return (
    <>
      <span hidden {...swapCurrent({ tab: active, page })} />
      <div className="space-y-6">
        {showFilters && (
          <SwapTabs
            value={active}
            // A pill keeps the page: the patch merges into the current
            // `{ tab, page }` and only the tab changes.
            items={pills.map((t) => ({
              value: t,
              label: every ? everyPillLabel(t) : PLATFORM_LABELS[t],
              state: { tab: t },
              href: paramPatch(sectionId, { tab: t === "all" ? null : t }),
            }))}
            listClassName={every ? PILL_TABS_LIST_CLASS : LIST_CLASS}
            triggerClassName={every ? PILL_TAB_CLASS : TAB_CLASS}
          />
        )}

        <div>
          {/* The pill swap's one skeleton (hidden otherwise). */}
          <CardsSkeleton
            cards={4}
            className="hidden group-data-[loading=replace]/swap:grid grid-cols-1 gap-6 md:grid-cols-2"
            cardClassName="h-72 [&:nth-child(n+3)]:hidden md:[&:nth-child(n+3)]:block"
          />
          <div className="group-data-[loading=replace]/swap:hidden group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
            {page === 1 ? (
              // Page 1 is clipped at 600px (the canonical `HighlightsCollapsible`). Its first
              // "Show more" expands the clip in place (a CSS checkbox, `OverflowProbe` saying
              // whether it clips at all); once open, Show less closes it and Show more pages on.
              <div data-clamp-root data-overflow="true" className="group/clip">
                <input id={clipId} type="checkbox" className="voices-open sr-only" aria-label="Show all voices" />
                <div className="relative">
                  <div data-clamp className="max-h-[600px] overflow-clip group-has-[.voices-open:checked]/clip:max-h-none">
                    {body}
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-[#0e0b16] dark:via-[#0e0b16]/80 group-data-[overflow=false]/clip:hidden group-has-[.voices-open:checked]/clip:hidden" />
                </div>
                <OverflowProbe />
                <ShowMoreLess
                  className="mt-4"
                  less={{ htmlFor: clipId, attrs: { "data-collapse-scroll": "" }, className: "hidden group-has-[.voices-open:checked]/clip:inline-block" }}
                  more={[
                    { htmlFor: clipId, className: "group-data-[overflow=false]/clip:hidden group-has-[.voices-open:checked]/clip:hidden" },
                    ...(nextControl ? [{ ...nextControl, className: "group-data-[overflow=true]/clip:hidden group-has-[.voices-open:checked]/clip:!inline-block" }] : []),
                  ]}
                />
              </div>
            ) : (
              <>
                {body}
                <ShowMoreLess
                  className="mt-4"
                  less={{
                    href: hrefWith(url, sectionId, { tab: tabParam, page: null }),
                    attrs: swap({ tab: active, page: 1 }, { kind: "more", href: paramPatch(sectionId, { tab: tabParam, page: null }), scroll: true }),
                  }}
                  more={nextControl}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
