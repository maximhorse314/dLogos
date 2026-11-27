import { ChevronUp, HelpCircle, Lightbulb, Share2, Star } from "lucide-react";
import { cn } from "@/utils/utils";
import type { Topic } from "@/interfaces/podcast";
import { SwapTabs } from "../../islands/SwapTabs";
import { SwapSortMenu, type SwapSortItem } from "../../islands/SwapSortMenu";
import { RowsSkeleton } from "../../primitives/SectionSkeleton";
import { ShowMoreLess } from "../../primitives/ShowMoreLess";
import {
  PILL_BAR_CLASS,
  PILL_CONTROL_CLASS,
  PILL_COUNT_CLASS,
  PILL_LABEL_CLASS,
  PILL_TAB_CLASS,
  PILL_TABS_LIST_CLASS,
} from "../../primitives/pillTabs";
import { SiteLink } from "../../primitives/SiteLink";
import { action, swap, swapCurrent } from "../../primitives/delegated";
import { paramPatch } from "../../lib/urlState";
import s from "./ShapeBody.module.css";

/**
 * THE SHARED "SHAPE WHAT GETS DISCUSSED" BODY — the tab pills, sort menu, rows and Show more /
 * Show less of every page's Topics & Questions. One markup for the podcast page (the show's
 * rows, a "for <speaker>" line per row) and the nomination page (the pair's rows): `ShapeSection`
 * resolves the subject's rows into a `ShapeView` and passes the page's row wiring as
 * `ShapeRowOptions`; nothing here branches on the page.
 *
 * State is `{ tab, count, sort }` (count = rows shown: 3, then +3), carried in the URL as
 * `?shape_tab=` / `_count=` / `_sort=` and swapped through the page's `SwapRegion`. Owner / admin
 * row menus (edit, delete, feature) are not rendered (Admin Hub).
 *
 * Look: the section filter pills (`primitives/pillTabs`, "What People Are Saying"'s) with counts,
 * the sort as a pill-shaped menu, numbered fan rows on hairlines, the item at reading size and
 * the upvote as a pill (the nomination page's airy design, Brian 2026-09-26, now on both pages).
 */

export const SHAPE_INITIAL = 3;
/** The empty "All" tab's hint (the nomination's skeleton fit sizes its lines). */
export const SHAPE_EMPTY_HINT = "Be the first to suggest a topic or ask a question for this dialogue";
const SHAPE_STEP = 3;
/** The most rows a state may ask for (`?shape_count=` is clamped to it). */
export const SHAPE_MAX = 100;
const DESCRIPTION_PEEK_CHARS = 120;

export type ShapeTab = "featured" | "all" | "topics" | "questions";
export type ShapeSort = "recent" | "top";
export type ShapeRow = Topic & { _type: "topic" | "question" };

export const SHAPE_TABS: readonly ShapeTab[] = ["featured", "all", "topics", "questions"];
/** Every page's default order: the most-upvoted fan items lead. */
export const SHAPE_DEFAULT_SORT: ShapeSort = "top";

const TAB_LABEL: Record<ShapeTab, string> = { featured: "Featured", all: "All", topics: "Topics", questions: "Questions" };
const SORT_LABEL: Record<ShapeSort, string> = { recent: "Most recent", top: "Most upvoted" };

export const SUGGEST_BUTTON_CLASS =
  "px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 inline-flex items-center gap-1.5";

// ─── The model ───────────────────────────────────────────────────────────────

/** The original's `sortBySelection`: votes only (a stable sort keeps the
 *  source order on ties), or newest first. */
const byRecent = (a: Topic, b: Topic) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
const byVotes = (a: Topic, b: Topic) => (b.votes_count || 0) - (a.votes_count || 0);
export const comparatorFor = (sort: ShapeSort) => (sort === "top" ? byVotes : byRecent);

/** User rows first, AI rows after — fills the first three with fan content. */
export const userFirst = <T extends Topic>(rows: T[]) => [...rows.filter((r) => r.source !== "ai"), ...rows.filter((r) => r.source === "ai")];

export const typed = (t: Topic): ShapeRow => ({ ...t, _type: t.type === "question" ? "question" : "topic" });

/** Featured shows when anything is featured — for everyone alike (curating it is the hub's job). */
export function visibleTabsFor(featuredCount: number | null): ShapeTab[] {
  return SHAPE_TABS.filter((t) => t !== "featured" || (featuredCount ?? 0) > 0);
}

export interface ShapeView {
  activeTab: ShapeTab;
  visibleTabs: ShapeTab[];
  /** Null: the count is unknown (its read failed), so the tab shows no number. */
  counts: Record<ShapeTab, number | null>;
  /** The active tab's rows, in display order. */
  rows: ShapeRow[];
}

/** A state from the URL or a swap, clamped. */
export function parseShapeState(raw: { tab?: unknown; count?: unknown; sort?: unknown }) {
  const count = Math.floor(Number(raw.count));
  return {
    tab: SHAPE_TABS.includes(raw.tab as ShapeTab) ? (raw.tab as ShapeTab) : null,
    count: Number.isFinite(count) && count > 0 ? Math.min(count, SHAPE_MAX) : SHAPE_INITIAL,
    sort: raw.sort === "top" || raw.sort === "recent" ? (raw.sort as ShapeSort) : SHAPE_DEFAULT_SORT,
  };
}

// ─── The body ────────────────────────────────────────────────────────────────

export interface ShapeRowOptions {
  /** The verified viewer: their own rows can't be upvoted. */
  viewerProfileId: string | null;
  /** The row's share control (a direct copy, or the page's share dialog). */
  shareAttrs: (row: ShapeRow) => Record<string, string>;
  /** Extra `data-*` for the upvote action (the podcast page's share-after-upvote context). */
  upvoteExtra?: (row: ShapeRow) => Record<string, string>;
  /** A show-wide list: the speaker a row is about ("for <name>"). */
  speaker?: (row: ShapeRow) => { name: string; href: string } | null;
}

export function ShapeBody({ view, count, sort, options }: { view: ShapeView; count: number; sort: ShapeSort; options: ShapeRowOptions }) {
  const { activeTab } = view;
  const sortParam = (value: ShapeSort) => (value === SHAPE_DEFAULT_SORT ? null : value);
  const sortItems: SwapSortItem[] = (["top", "recent"] as const).map((value) => ({
    value,
    label: SORT_LABEL[value],
    state: { tab: activeTab, count: SHAPE_INITIAL, sort: value },
    href: paramPatch("shape", { tab: activeTab, count: null, sort: sortParam(value) }),
  }));

  return (
    <>
      <span hidden {...swapCurrent({ tab: activeTab, count, sort })} />
      <SwapTabs
        value={activeTab}
        items={view.visibleTabs.map((key) => ({
          value: key,
          label: (
            <span className={PILL_LABEL_CLASS}>
              {TAB_LABEL[key]}
              {view.counts[key] !== null && <span className={PILL_COUNT_CLASS}>{view.counts[key]}</span>}
            </span>
          ),
          state: { tab: key, count: SHAPE_INITIAL, sort },
          href: paramPatch("shape", { tab: key, count: null, sort: sortParam(sort) }),
        }))}
        className={PILL_BAR_CLASS}
        listClassName={PILL_TABS_LIST_CLASS}
        triggerClassName={PILL_TAB_CLASS}
        trailing={<SwapSortMenu value={sort} items={sortItems} triggerLabel={SORT_LABEL[sort]} className={PILL_CONTROL_CLASS} />}
      />

      {/* The tab swap's one skeleton (hidden otherwise). Row pitch ≈ a topic row's. */}
      <RowsSkeleton rows={SHAPE_INITIAL} avatar="tall" className="hidden group-data-[loading=replace]/swap:block pt-5 space-y-10" />
      <div className="group-data-[loading=replace]/swap:hidden group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
        <ShapePanel view={view} count={count} sort={sort} sortParam={sortParam(sort)} options={options} />
      </div>
    </>
  );
}

function ShapePanel({
  view,
  count,
  sort,
  sortParam,
  options,
}: {
  view: ShapeView;
  count: number;
  sort: ShapeSort;
  sortParam: ShapeSort | null;
  options: ShapeRowOptions;
}) {
  const { activeTab: tab, rows } = view;
  if (rows.length === 0) {
    const Icon = tab === "featured" ? Star : tab === "topics" ? Lightbulb : HelpCircle;
    return (
      <div className="py-16 text-center">
        <Icon className="w-12 h-12 mx-auto text-dld-ink/20 dark:text-white/20 mb-4" />
        <p className="text-dld-ink/60 dark:text-white/60 mb-4">
          {tab === "featured" ? "No featured items yet" : tab === "all" ? "No topics or questions yet" : `No ${tab} yet`}
        </p>
        <p className="text-sm text-dld-ink/45 dark:text-white/45">
          {tab === "featured"
            ? "Featured topics and questions will appear here"
            : tab === "all"
              ? SHAPE_EMPTY_HINT
              : `Be the first to ${tab === "topics" ? "suggest a topic" : "ask a question"} for this dialogue`}
        </p>
      </div>
    );
  }

  const isSuggested = (item: ShapeRow) => item.source === "ai" && (item.votes_count || 0) === 0;
  const visibleCount = Math.min(Math.max(count, SHAPE_INITIAL), rows.length);
  const visibleData = rows.slice(0, visibleCount);
  const claimedItems = visibleData.filter((item) => !isSuggested(item));
  const suggestedItems = visibleData.filter(isSuggested);
  const hasMore = rows.length > visibleCount;
  const canShowLess = visibleCount > SHAPE_INITIAL;
  // Not capped by `rows.length`: the rows are read one past the shown count, so the next
  // state reads its own (`ShapeSection`) and clamps to what exists.
  const nextCount = Math.min(visibleCount + SHAPE_STEP, SHAPE_MAX);

  return (
    <>
      {/* Only fan items are numbered; AI suggestions below stay unranked. */}
      {claimedItems.map((item, i) => (
        <TopicRow key={item.id} item={item} tab={tab} options={options} rank={i + 1} />
      ))}
      {suggestedItems.length > 0 && (
        <>
          <p className="mt-2 px-1 py-2 text-xs font-medium uppercase tracking-wider text-dld-ink/45 dark:text-white/45">Suggested</p>
          <div className="opacity-70">
            {suggestedItems.map((item) => (
              <TopicRow key={item.id} item={item} tab={tab} options={options} />
            ))}
          </div>
        </>
      )}
      <ShowMoreLess
        className="mt-8 mb-8"
        less={
          canShowLess
            ? { attrs: swap({ tab, count: SHAPE_INITIAL, sort }, { kind: "more", href: paramPatch("shape", { tab, count: null, sort: sortParam }), scroll: true }) }
            : null
        }
        more={hasMore ? { attrs: swap({ tab, count: nextCount, sort }, { kind: "more", href: paramPatch("shape", { tab, count: nextCount, sort: sortParam }) }) } : null}
      />
    </>
  );
}

/**
 * One row: the number, the item at reading size, the upvote as a pill on the right. The owner
 * cannot vote on their own item, and a second tap removes the vote. The type icon shows on "All"
 * only (the other tabs are one type).
 */
function TopicRow({ item, tab, options, rank }: { item: ShapeRow; tab: ShapeTab; options: ShapeRowOptions; rank?: number }) {
  const isOwner = !!options.viewerProfileId && options.viewerProfileId === item.creator_id;
  const voted = !!item.has_voted && !isOwner;
  const votes = item.votes_count || 0;
  const hasDescription = !!item.description && item.description.trim().length > 0;
  const hasPeek = hasDescription && item.description!.length > DESCRIPTION_PEEK_CHARS;
  const descId = `shape-desc-${tab}-${item.id}`;
  const speaker = options.speaker?.(item) ?? null;

  return (
    <div className={s.row}>
      <span className={s.rank}>{rank ?? ""}</span>
      <div className={s.content}>
        <div className={s.head}>
          {tab === "all" &&
            (item._type === "question" ? (
              <HelpCircle className={s.iconQuestion} aria-label="Question" />
            ) : (
              <Lightbulb className={s.iconTopic} aria-label="Topic" />
            ))}
          <p className={s.title}>{item.title}</p>
        </div>
        {hasDescription && (
          <div className={s.descWrap}>
            {hasPeek && <input id={descId} type="checkbox" className="sr-only" aria-label="Read more" />}
            <p className={s.desc}>{item.description}</p>
            {hasPeek && (
              <label htmlFor={descId} className={s.readMore}>
                <span className={s.more}>Read more</span>
                <span className={s.less}>Show less</span>
              </label>
            )}
          </div>
        )}
        {speaker && (
          <p className={s.speaker}>
            for{" "}
            <SiteLink href={speaker.href} prefetch={false} className={s.speakerLink}>
              {speaker.name}
            </SiteLink>
          </p>
        )}
      </div>
      <div className={s.actions}>
        <button
          type="button"
          disabled={isOwner}
          aria-pressed={voted}
          aria-label={voted ? `Remove your upvote (${votes})` : `Upvote (${votes})`}
          {...(isOwner ? {} : action("topic-upvote", { topicId: item.id, voted: String(!!item.has_voted), ...options.upvoteExtra?.(item) }))}
          title={isOwner ? "You can't vote on your own item" : voted ? "Tap to remove your vote" : "Upvote"}
          className={cn(s.vote, isOwner ? s.voteOwner : voted ? s.voteOn : s.voteOff)}
        >
          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          {votes}
        </button>
        <button type="button" {...options.shareAttrs(item)} className={s.share} title="Share">
          <Share2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
