import { cache } from "react";
import { cacheLife } from "next/cache";
import { callService } from "@/lib/services/callService";
import { countTopicTabs, listTopicSpeakerNames, listTopicsWithStats, readTopicsPage, type TopicFilter, type TopicsWithStatsQuery, type TopicTabCounts } from "@/services/topics";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";
import type { Topic } from "@/interfaces/podcast";
import { timedQuery } from "../../lib/timing";
import { rethrowNextErrors } from "../../lib/loaderUtils";
import { nullOnFailure } from "../../lib/nullOnFailure";

/**
 * The Shape section's reads — ONE set for every page, keyed by the subject (`ShapeSubject`):
 * a podcast page asks for the show's rows (no speaker), a nomination page for the pair's (the
 * nominee set). The narrower page is a filter on the broader one; nothing here knows a page.
 *
 * Rows are `services/topics` `listTopicsWithStats` (the `get_topics_with_stats` port, with
 * `is_featured`), with the viewer's profile id for `has_voted`. Totals are `countTopicTabs` (one
 * statement) with the same filter. All through `callService`.
 *
 * Speaker scope: the profile id is the canonical filter; the handle is only used when there is
 * no profile id and it is a valid X handle (an X-less nominee's URL key is a slug). The RPC ANDs
 * the two when both are sent, so sending only one keeps the rows and the head counts identical.
 */

export interface ShapeSubject {
  podcastId: string;
  /** For links ("for <speaker>") and log context. */
  podcastSlug: string;
  /** The nominee (a nomination page); null → the whole show (a podcast page). */
  speakerProfileId: string | null;
  /** Legacy fallback for a nominee with no profile row. */
  speakerXHandle: string | null;
  /**
   * A nomination page's first paint names its pair by the route's slugs: the reads resolve the pair in
   * their own statement, so they start beside the page's core read. A swap (ids in hand) leaves it null.
   */
  pair?: { podcastSlug: string; nomineeSlug: string } | null;
}

/** The pair's slugs as one cache-key primitive (a slug never holds "/"), and the filter they name. */
export const shapePairSlugsOf = (s: Pick<ShapeSubject, "pair">): string | null => (s.pair ? `${s.pair.podcastSlug}/${s.pair.nomineeSlug}` : null);
const pairFilterOf = (slugs: string): TopicFilter => {
  const [podcastSlug, nomineeSlug] = slugs.split("/");
  return { pair: { podcastSlug, nomineeSlug } };
};

export type ShapeType = "statement" | "question";
export type ShapeRpcSort = "most_recent" | "most_upvoted";

/** Each tab's count; null when its head count failed (the tab then shows no number, never 0). */
export interface ShapeTotals {
  all: number | null;
  topics: number | null;
  questions: number | null;
  featured: number | null;
}

/** The speaker filter both reads apply (see the file comment). */
function speakerScope(speakerProfileId: string | null, speakerXHandle: string | null) {
  if (speakerProfileId) return { profileId: speakerProfileId, handle: null };
  const formatted = speakerXHandle ? formatTwitterHandle(speakerXHandle) : null;
  return { profileId: null, handle: formatted && isValidTwitterHandle(formatted) ? formatted : null };
}

const pageOf = (speakerProfileId: string | null, speakerXHandle: string | null) =>
  speakerProfileId || speakerXHandle ? "nomination" : "podcast";

/**
 * The subject's first `limit` rows of one type (null → both, merged and ordered by the RPC).
 * Errors throw: the section's boundary shows the failure.
 */
async function fetchShapeRows(
    podcastId: string,
    speakerProfileId: string | null,
    speakerXHandle: string | null,
    type: ShapeType | null,
    sort: ShapeRpcSort,
    limit: number,
    viewerProfileId: string | null,
  logSlug: string,
): Promise<Topic[]> {
    const scope = speakerScope(speakerProfileId, speakerXHandle);
    const page = pageOf(speakerProfileId, speakerXHandle);
    const ctx = { slug: logSlug, nominee: speakerProfileId ?? speakerXHandle ?? "" };
    const query = {
      podcastId,
      speakerXHandle: scope.handle,
      speakerProfileId: scope.profileId,
      type,
      sort,
      trendingDays: 7,
      limit,
      offset: 0,
      userId: viewerProfileId,
    };
    const { data } = await timedQuery(`shape:${type ?? "all"}`, callService(listTopicsWithStats, query), { page, ...ctx });
    return data as unknown as Topic[];
}


/**
 * The subject's two reads as queries (`services/topics`): its rows for one tab / sort / count, and
 * its tab counts. `loadShapePage` runs them in one statement; the nomination page's swap action runs
 * them beside the pair's gate (`services/nominations` `readShapeSwap`).
 */
export function shapeQueries(
  subject: Pick<ShapeSubject, "podcastId" | "speakerProfileId" | "speakerXHandle">,
  type: ShapeType | null,
  sort: ShapeRpcSort,
  limit: number,
  viewerProfileId: string | null,
): { rows: TopicsWithStatsQuery; counts: TopicFilter } {
  const scope = speakerScope(subject.speakerProfileId, subject.speakerXHandle);
  return {
    rows: { podcastId: subject.podcastId, speakerXHandle: scope.handle, speakerProfileId: scope.profileId, type, sort, trendingDays: 7, limit, offset: 0, userId: viewerProfileId },
    counts: { podcastId: subject.podcastId, speakerProfileId: scope.profileId, speakerXHandle: scope.handle },
  };
}

/** A topics view's tab counts as the section labels them. */
export const shapeTotalsOf = (c: TopicTabCounts): ShapeTotals => ({ all: c.all, topics: c.statements, questions: c.questions, featured: c.featured });

/**
 * Rows and totals per request in ONE statement (`readTopicsPage`): a swap, or a viewer's own render.
 * `cache()`d on the subject's primitives, so a page that starts a viewer's page early (`startShapeViewerPage`,
 * in its second wave) hands the viewer hole the same promise. Errors throw (the caller's boundary, or the
 * swap renders nothing).
 */
export function loadShapePage(
  subject: ShapeSubject,
  type: ShapeType | null,
  sort: ShapeRpcSort,
  limit: number,
  viewerProfileId: string | null,
): Promise<{ rows: Topic[]; totals: ShapeTotals }> {
  return shapePageOnce(subject.podcastId, subject.podcastSlug, subject.speakerProfileId, subject.speakerXHandle, type, sort, limit, viewerProfileId);
}

const shapePageOnce = cache(
  async (
    podcastId: string,
    podcastSlug: string,
    speakerProfileId: string | null,
    speakerXHandle: string | null,
    type: ShapeType | null,
    sort: ShapeRpcSort,
    limit: number,
    viewerProfileId: string | null,
  ): Promise<{ rows: Topic[]; totals: ShapeTotals }> => {
    const subject = { podcastId, podcastSlug, speakerProfileId, speakerXHandle };
    const page = pageOf(speakerProfileId, speakerXHandle);
    const ctx = { page, slug: podcastSlug, nominee: speakerProfileId ?? speakerXHandle ?? "" };
    const { data } = await timedQuery(`shape:${type ?? "all"}`, callService(readTopicsPage, shapeQueries(subject, type, sort, limit, viewerProfileId)), ctx);
    return { rows: data.rows as unknown as Topic[], totals: shapeTotalsOf(data.counts) };
  },
);

/**
 * The same rows in the content tier, for a page whose section lands in its saved page (the
 * nomination page): no viewer, so no `has_voted` and no own-row check — the section's
 * `SwapRegion` re-renders them for a signed-in viewer on hydration. A failed read is held seconds
 * inside the cache (`nullOnFailure`) and throws outside it, to the section's error boundary.
 */
export const loadShapeRowsCached = cache(
  async (podcastId: string, speakerProfileId: string | null, speakerXHandle: string | null, type: ShapeType | null, sort: ShapeRpcSort, limit: number, logSlug: string) => {
    const rows = await shapeRowsCached(podcastId, speakerProfileId, speakerXHandle, type, sort, limit, logSlug);
    if (!rows) throw new Error("[shape] rows failed");
    return rows;
  },
);

async function shapeRowsCached(
  podcastId: string,
  speakerProfileId: string | null,
  speakerXHandle: string | null,
  type: ShapeType | null,
  sort: ShapeRpcSort,
  limit: number,
  logSlug: string,
): Promise<Topic[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("shape rows", () => fetchShapeRows(podcastId, speakerProfileId, speakerXHandle, type, sort, limit, null, logSlug), {
    page: pageOf(speakerProfileId, speakerXHandle),
    slug: logSlug,
  });
}

/**
 * The subject's true totals — every tab label's count, whichever tab is open (a count from the
 * loaded rows would change as Show more loads more). One statement in the rows' wave; a failed
 * read is every count null (reported by `callService`), never 0.
 */
async function fetchShapeTotals(podcastId: string, speakerProfileId: string | null, speakerXHandle: string | null, logSlug: string): Promise<ShapeTotals> {
    const scope = speakerScope(speakerProfileId, speakerXHandle);
    const page = pageOf(speakerProfileId, speakerXHandle);
    const filter = { podcastId, speakerProfileId: scope.profileId, speakerXHandle: scope.handle };
    try {
      const { data } = await timedQuery("shape:counts", callService(countTopicTabs, filter), { page, slug: logSlug });
      return { all: data.all, topics: data.statements, questions: data.questions, featured: data.featured };
    } catch (error) {
      rethrowNextErrors(error);
      return { all: null, topics: null, questions: null, featured: null };
    }
}

export const loadShapeTotals = cache(fetchShapeTotals);

/** The totals in the content tier (`loadShapeRowsCached`'s twin); an answer with a failed count is held seconds. */
export const loadShapeTotalsCached = cache(async (podcastId: string, speakerProfileId: string | null, speakerXHandle: string | null, logSlug: string) => {
  const totals = await shapeTotalsCached(podcastId, speakerProfileId, speakerXHandle, logSlug);
  if (!totals) throw new Error("[shape] totals failed");
  return totals;
});

async function shapeTotalsCached(podcastId: string, speakerProfileId: string | null, speakerXHandle: string | null, logSlug: string): Promise<ShapeTotals | null> {
  "use cache";
  cacheLife("content");
  const totals = await nullOnFailure("shape totals", () => fetchShapeTotals(podcastId, speakerProfileId, speakerXHandle, logSlug), {
    page: pageOf(speakerProfileId, speakerXHandle),
    slug: logSlug,
  });
  // A tab count that failed is held seconds too (the shortest lifetime in an entry wins).
  if (totals && Object.values(totals).includes(null)) cacheLife("seconds");
  return totals;
}

/**
 * A nomination's first paint (content tier), by the route's slugs: its rows AND its tab counts in ONE
 * statement (`readTopicsPage`) that resolves the pair itself, so it starts in the page's first wave
 * (`startPageReads`). Rows and counts fail together: a failed read throws to the section's boundary
 * (held seconds inside the cache, `nullOnFailure`).
 */
export const loadShapePairCached = cache(async (pairSlugs: string, type: ShapeType | null, sort: ShapeRpcSort, limit: number, logSlug: string) => {
  const page = await shapePairCached(pairSlugs, type, sort, limit, logSlug);
  if (!page) throw new Error("[shape] rows failed");
  return page;
});

async function shapePairCached(pairSlugs: string, type: ShapeType | null, sort: ShapeRpcSort, limit: number, logSlug: string): Promise<{ rows: Topic[]; totals: ShapeTotals } | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "shape rows",
    async () => {
      const { data } = await timedQuery(`shape:${type ?? "all"}`, callService(readTopicsPage, shapePairQuery(pairSlugs, type, sort, limit)), { page: "nomination", slug: logSlug, nominee: pairSlugs });
      return toShapePage(data);
    },
    { page: "nomination", slug: logSlug },
  );
}

/**
 * A pair's Shape page by the route's slugs, as `readTopicsPage` (or a page bundle beside other reads,
 * the nomination page's section pages) takes it: the rows for one tab and sort, the counts over the pair.
 */
export function shapePairQuery(pairSlugs: string, type: ShapeType | null, sort: ShapeRpcSort, limit: number): { rows: TopicsWithStatsQuery; counts: TopicFilter } {
  const filter = pairFilterOf(pairSlugs);
  return { rows: { ...filter, type, sort, trendingDays: 7, limit, offset: 0, userId: null }, counts: filter };
}

/** A topics page (`readTopicsPage`'s answer) as the section renders it. */
export const toShapePage = (data: { rows: unknown[]; counts: TopicTabCounts }): { rows: Topic[]; totals: ShapeTotals } => ({ rows: data.rows as unknown as Topic[], totals: shapeTotalsOf(data.counts) });

/**
 * Display names for the speakers a show-wide list's rows are about — the original resolves each
 * handle through `/api/v2/profiles/search`; here one `profiles` read by canonical handle
 * (`@lowercase`). `handles` is the sorted, comma-joined bare handles (a `cache()` key).
 * Best-effort: no name → the handle is shown, as in the original.
 */
async function fetchSpeakerNames(handles: string, logSlug: string): Promise<Record<string, string>> {
  const list = handles.split(",").filter(Boolean);
  if (list.length === 0) return {};
  const { data } = await timedQuery("shape:speakers", callService(listTopicSpeakerNames, list), { page: "podcast", slug: logSlug });
  return data;
}

function noNames(logSlug: string) {
  return (error: unknown): Record<string, string> => {
    rethrowNextErrors(error);
    console.error("[podcast] shape speaker names failed", { slug: logSlug, error });
    return {};
  };
}

export const loadSpeakerNames = cache((handles: string, logSlug: string) => fetchSpeakerNames(handles, logSlug).catch(noNames(logSlug)));

/** The names in the content tier (`loadShapeRowsCached`'s twin); a failure is held seconds and is no names. */
export const loadSpeakerNamesCached = cache((handles: string, logSlug: string) =>
  speakerNamesCached(handles, logSlug)
    .then((names) => names ?? {})
    .catch(noNames(logSlug)),
);

async function speakerNamesCached(handles: string, logSlug: string): Promise<Record<string, string> | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("shape speaker names", () => fetchSpeakerNames(handles, logSlug), { page: "podcast", slug: logSlug });
}
