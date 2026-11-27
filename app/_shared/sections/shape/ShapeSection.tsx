import { Lightbulb } from "lucide-react";
import { SwapRegion } from "../../islands/SwapRegion";
import { ViewerSlot } from "../../lib/viewer/slots";
import { SectionShell } from "../../primitives/SectionShell";
import { readIntParam, readParam, type UrlState } from "../../lib/urlState";
import {
  SHAPE_INITIAL,
  SHAPE_MAX,
  SUGGEST_BUTTON_CLASS,
  ShapeBody,
  comparatorFor,
  parseShapeState,
  typed,
  userFirst,
  visibleTabsFor,
  type ShapeRowOptions,
  type ShapeSort,
  type ShapeTab,
  type ShapeView,
} from "./ShapeBody";
import type { Topic } from "@/interfaces/podcast";
import { inWave2 } from "../../lib/waves";
import { loadShapePage, loadShapePairCached, loadShapeRowsCached, loadShapeTotalsCached, loadSpeakerNames, loadSpeakerNamesCached, shapePairSlugsOf, type ShapeSubject, type ShapeTotals } from "./load";

/**
 * THE SHARED TOPICS & QUESTIONS SECTION — one section, one data path, for every page. The page
 * passes its SUBJECT (`ShapeSubject`: the show, or the show + nominee) and its own wiring — frame,
 * titles, the suggest dialog's `data-*`, the row share control, its bound swap action — and
 * nothing else differs: the same reads, tabs, counts, default sort and rows.
 *
 * Per state `{ tab, count, sort }` (`ShapeSectionBody`, first paint and every swap):
 * - **All**: the subject's first `count + 1` rows of both types (one past the shown rows says
 *   whether there is more). **Topics** / **Questions**: that type's first `count + 1` instead.
 *   **Featured**: the first `SHAPE_MAX` rows, filtered (the RPC has no featured filter).
 * - **Counts** are the subject's true totals, read with the rows: one statement per request (`loadShapePage`).
 * - A show-wide subject (no nominee) names each row's speaker ("for <name>").
 */

export interface ShapeViewer {
  viewerProfileId: string | null;
}

/** Page wiring for the rows (everything in `ShapeRowOptions` but the viewer and speaker line). */
export type ShapePageRowOptions = Pick<ShapeRowOptions, "shareAttrs" | "upvoteExtra">;

export interface ShapeSectionBodyProps {
  subject: ShapeSubject;
  viewer: ShapeViewer;
  tab: ShapeTab | null;
  count: number;
  sort: ShapeSort;
  rowOptions: ShapePageRowOptions;
  /** Read through the content-tier cache, with no viewer (`load.ts`): for a section that lands in
   *  a saved page. Its `SwapRegion` applies the URL's state on hydration; the body is a viewer
   *  slot (`shape`, its `state` in the args) the page renders for a signed-in viewer. */
  cached?: boolean;
  /** The rows and totals, already read by the caller (the nomination page's swap reads them in its
   *  one statement, `readShapeSwap`, over `shapeQueries`); the body then reads nothing for them. */
  data?: { rows: Topic[]; totals: ShapeTotals };
  /** A show-wide list's speaker names (bare lowercase handle → name), already read by the caller (the
   *  podcast page's sections statement reads every topic speaker's on the show); the body then reads none. */
  speakerNames?: Record<string, string>;
}

/** What one state reads: a tab's type (null: both) and how many rows (one past the shown ones says whether there is more). */
export function shapeReadOf(tab: ShapeTab | null, count: number) {
  return { type: tab === "topics" ? ("statement" as const) : tab === "questions" ? ("question" as const) : null, limit: tab === "featured" ? SHAPE_MAX : count + 1 };
}

export const shapeRpcSortOf = (sort: ShapeSort) => (sort === "top" ? "most_upvoted" : "most_recent");

/**
 * Starts a signed-in viewer's own Shape page in the default state (the state a saved page's section hands
 * its viewer hole), in the request's second wave (`inWave2`): the hole renders inside the section, after the
 * statement that gives the section its rows, so the read it starts there would be a third wave. The hole's
 * `loadShapePage` call gets this same promise (`cache()`d on the subject's primitives). Starting only.
 */
export function startShapeViewerPage(subject: ShapeSubject, viewerProfileId: string): void {
  const state = parseShapeState({});
  const { type, limit } = shapeReadOf(state.tab, state.count);
  void inWave2(() => loadShapePage(subject, type, shapeRpcSortOf(state.sort), limit, viewerProfileId)).catch(() => {});
}

export async function ShapeSectionBody({ subject, viewer: viewerIn, tab, count, sort, rowOptions, cached = false, data, speakerNames }: ShapeSectionBodyProps) {
  const viewer: ShapeViewer = cached ? { viewerProfileId: null } : viewerIn;
  const { podcastId, podcastSlug, speakerProfileId, speakerXHandle } = subject;
  const rpcSort = shapeRpcSortOf(sort);
  const { type, limit } = shapeReadOf(tab, count);

  const read: { rows: Topic[]; totals: ShapeTotals } =
    data ??
    (cached
      ? await (() => {
          // A pair named by its slugs: rows and counts in one statement that resolves it.
          const pairSlugs = shapePairSlugsOf(subject);
          if (pairSlugs) return loadShapePairCached(pairSlugs, type, rpcSort, limit, podcastSlug);
          return Promise.all([loadShapeRowsCached(podcastId, speakerProfileId, speakerXHandle, type, rpcSort, limit, podcastSlug), loadShapeTotalsCached(podcastId, speakerProfileId, speakerXHandle, podcastSlug)]).then(
            ([rows, totals]) => ({ rows, totals }),
          );
        })()
      : await loadShapePage(subject, type, rpcSort, limit, viewer.viewerProfileId));
  const { rows: loaded, totals } = read;

  const visibleTabs = visibleTabsFor(totals.featured);
  const activeTab: ShapeTab = tab && visibleTabs.includes(tab) ? tab : "all";
  const sorted = [...loaded].sort(comparatorFor(sort)).map(typed);
  // A hidden Featured tab (nothing featured) falls back to All: its rows are the
  // featured read's, which is All's first rows too.
  const rows = activeTab === "featured" ? sorted.filter((t) => t.is_featured) : sorted;

  const view: ShapeView = {
    activeTab,
    visibleTabs,
    counts: { featured: totals.featured, all: totals.all, topics: totals.topics, questions: totals.questions },
    rows: userFirst(rows),
  };

  const showWide = !speakerProfileId && !speakerXHandle;
  const handles = showWide
    ? Array.from(new Set(rows.flatMap((t) => (t.speaker_x_handle ? [t.speaker_x_handle.replace(/^@/, "").toLowerCase()] : [])))).sort()
    : [];
  const names = showWide ? (speakerNames ?? (await (cached ? loadSpeakerNamesCached : loadSpeakerNames)(handles.join(","), podcastSlug))) : {};

  return (
    <ShapeBody
      view={view}
      count={count}
      sort={sort}
      options={{
        viewerProfileId: viewer.viewerProfileId,
        ...rowOptions,
        speaker: showWide
          ? (item) => {
              const handle = item.speaker_x_handle?.replace(/^@/, "");
              if (!handle) return null;
              return { name: names[handle.toLowerCase()] || handle, href: `/podcasts/${podcastSlug}/guests/${handle}` };
            }
          : undefined,
      }}
    />
  );
}

const SHAPE_URL_STATE = { section: "shape", keys: ["tab", "count", "sort"] } as const;
export const SHAPE_DEFAULT_TITLE = "Shape What Gets Discussed";
export const SHAPE_DEFAULT_SUBTITLE = "Suggest topics and questions you want covered";

export interface ShapeSectionProps extends Omit<ShapeSectionBodyProps, "tab" | "count" | "sort"> {
  /** The request's URL state (`?shape_tab=` / `_count=` / `_sort=`). */
  url: UrlState;
  title?: string | null;
  subtitle?: string | null;
  /** `data-*` of "Suggest a topic or question" (the page's suggest dialog). */
  suggestAttrs: Record<string, string>;
  /** The page's frame (`SectionShell` `className`) and inner container. */
  frameClassName?: string;
  innerClassName?: string;
  /** The page's bound swap action (`SwapRegion`'s `action`), which renders `ShapeSectionBody`. */
  action: (state: string) => Promise<React.ReactNode>;
}

export async function ShapeSection({ url, title, subtitle, suggestAttrs, frameClassName, innerClassName, action, ...body }: ShapeSectionProps) {
  const state = parseShapeState({
    tab: readParam(url, "shape", "tab"),
    count: readIntParam(url, "shape", "count", SHAPE_INITIAL),
    sort: readParam(url, "shape", "sort"),
  });
  const content = await ShapeSectionBody({ ...body, ...state });

  return (
    <SectionShell
      title={title || SHAPE_DEFAULT_TITLE}
      subtitle={subtitle || SHAPE_DEFAULT_SUBTITLE}
      className={frameClassName}
      innerClassName={innerClassName}
      headerRight={
        <button type="button" {...suggestAttrs} className={SUGGEST_BUTTON_CLASS}>
          <Lightbulb className="w-4 h-4" />
          Suggest a topic or question
        </button>
      }
    >
      <SwapRegion action={action} urlState={body.cached ? SHAPE_URL_STATE : undefined}>
        {body.cached ? (
          // Own rows and upvotes: the signed-in viewer's body streams from the page's viewer hole.
          <ViewerSlot id="shape" args={{ state: JSON.stringify(state) }}>
            {content}
          </ViewerSlot>
        ) : (
          content
        )}
      </SwapRegion>
    </SectionShell>
  );
}
