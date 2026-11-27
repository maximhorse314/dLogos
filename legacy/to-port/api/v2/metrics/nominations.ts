import { NextApiRequest, NextApiResponse } from "next";
import { ApiResponse } from "@/types/api";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { buildPostHogQueryForSharesByPage } from "@/components/admin/metrics/metricEvents";
import { queryPostHog } from "@/legacy/to-port/api/v2/metrics";

const VALID_MODES = ["velocity", "risers", "leaders", "recent", "best_ratio", "most_shared"] as const;
type Mode = (typeof VALID_MODES)[number];

// Sort orders the DB RPC can't express itself (they depend on PostHog-sourced
// share counts, which the RPC has no knowledge of) — computed after merge.
const POST_MERGE_MODES: readonly Mode[] = ["best_ratio", "most_shared"];

// When a post-merge sort is requested, the RPC is just a candidate pool —
// fetch generously so the re-sort/paginate below sees the whole active set.
// Real scale today is a few hundred active nominations at most, so this is
// comfortably a full scan, not a sample.
const POST_MERGE_CANDIDATE_POOL = 500;

interface NominationMomentumRow {
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  nominee_profile_id: string;
  nominee_slug: string | null;
  x_handle: string | null;
  nominee_name: string | null;
  nominee_image_url: string | null;
  votes_total: number;
  votes_window: number;
  votes_prev_window: number | null;
  pct_change: number | null;
  first_vote_at: string;
  last_vote_at: string;
  shared_count: number;
  sparkline: Array<{ date: string; value: number }>;
}

interface NominationItem {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  nomineeProfileId: string;
  nomineeSlug: string | null;
  xHandle: string | null;
  nomineeName: string | null;
  nomineeImageUrl: string | null;
  votesTotal: number;
  votesWindow: number;
  /** null in "all time" mode — there's no prior window to compare against. */
  votesPrevWindow: number | null;
  pctChange: number | null;
  firstVoteAt: string;
  lastVoteAt: string;
  /** Shares in the selected window, from PostHog (see buildPostHogQueryForSharesByPage) — NOT the DB shared_count (see gotcha g121). */
  sharesWindow: number;
  /** sharesWindow / votesWindow. null when votesWindow is 0 (nothing to divide by). */
  ratio: number | null;
  sparkline: Array<{ date: string; value: number }>;
  nominationUrl: string | null;
}

function mapRow(row: NominationMomentumRow): Omit<NominationItem, "sharesWindow" | "ratio"> {
  return {
    podcastId: row.podcast_id,
    podcastName: row.podcast_name,
    podcastSlug: row.podcast_slug,
    nomineeProfileId: row.nominee_profile_id,
    nomineeSlug: row.nominee_slug ?? null,
    xHandle: row.x_handle ?? null,
    nomineeName: row.nominee_name ?? null,
    nomineeImageUrl: row.nominee_image_url ?? null,
    votesTotal: row.votes_total,
    votesWindow: row.votes_window,
    votesPrevWindow: row.votes_prev_window ?? null,
    pctChange: row.pct_change ?? null,
    firstVoteAt: row.first_vote_at,
    lastVoteAt: row.last_vote_at,
    sparkline: row.sparkline ?? [],
    nominationUrl:
      row.podcast_slug && row.nominee_slug
        ? `/podcasts/${row.podcast_slug}/guests/${row.nominee_slug}`
        : null,
  };
}

/** lowercase, strip a leading '@' — same normalization the rest of the
 *  nomination-search/share code uses, so a PostHog key lines up with either
 *  a DB row's slug or its x_handle regardless of which one was captured. */
function normalizeKey(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim().toLowerCase().replace(/^@/, "");
  return trimmed || null;
}

/** podcast_id -> normalized nominee key -> share count, for the selected window. */
async function getSharesByPageMap(days: number | null): Promise<Map<string, number>> {
  const result = await queryPostHog(buildPostHogQueryForSharesByPage(days), `shares_by_page_${days ?? "all"}`);
  const map = new Map<string, number>();
  for (const row of result?.results ?? []) {
    const [podcastId, nomineeKeyRaw, shares] = row as [string, string, number];
    const nomineeKey = normalizeKey(nomineeKeyRaw);
    if (!podcastId || !nomineeKey) continue;
    map.set(`${podcastId}:${nomineeKey}`, Number(shares) || 0);
  }
  return map;
}

function mergeShares(
  items: Array<Omit<NominationItem, "sharesWindow" | "ratio">>,
  sharesMap: Map<string, number>
): NominationItem[] {
  return items.map((item) => {
    const bySlug = normalizeKey(item.nomineeSlug);
    const byHandle = normalizeKey(item.xHandle);
    const sharesWindow: number =
      (bySlug ? sharesMap.get(`${item.podcastId}:${bySlug}`) : undefined) ??
      (byHandle ? sharesMap.get(`${item.podcastId}:${byHandle}`) : undefined) ??
      0;
    const ratio = item.votesWindow > 0 ? Math.round((sharesWindow / item.votesWindow) * 10000) / 10000 : null;
    return { ...item, sharesWindow, ratio };
  });
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<
    ApiResponse<{ mode: Mode; days: number | null; page: number; hasMore: boolean; items: NominationItem[] }>
  >
) {
  const { method } = req;

  if (method !== "GET") {
    return res.status(405).json(errorResponse(`Method ${method} Not Allowed`));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
    rateLimit: { maxRequests: 30, windowMs: 60000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  // Validate mode
  const rawMode = String(req.query.mode ?? "velocity");
  if (!VALID_MODES.includes(rawMode as Mode)) {
    return res
      .status(400)
      .json(errorResponse(`Invalid mode "${rawMode}". Must be one of: ${VALID_MODES.join(", ")}`));
  }
  const mode = rawMode as Mode;
  const isPostMergeSort = POST_MERGE_MODES.includes(mode);

  // Validate days — "all" means no window, otherwise 1–90 (default 7).
  const rawDays = req.query.days;
  const days = rawDays === "all" ? null : (() => {
    const n = rawDays !== undefined ? Number(rawDays) : 7;
    return Number.isInteger(n) && n >= 1 && n <= 90 ? n : 7;
  })();

  // Validate limit (1–50, default 10) and page (>=1, default 1).
  const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 10;
  const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 50 ? rawLimit : 10;
  const rawPage = req.query.page !== undefined ? Number(req.query.page) : 1;
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const offset = (page - 1) * limit;

  // Free-text search over nominee/podcast display fields (replaces the
  // separate ES popover — this filters the table itself, see BLD-2242
  // follow-up feedback). Trimmed; empty string is treated as "no search".
  const rawSearch = req.query.q;
  const search = typeof rawSearch === "string" && rawSearch.trim() ? rawSearch.trim() : null;

  // Optional exact-match filters (podcast/guest dropdowns) — UUID-shaped, silently
  // ignored if malformed rather than 400ing (they're narrowing, not required input).
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const rawPodcastId = req.query.podcast_id;
  const podcastId = typeof rawPodcastId === "string" && UUID_RE.test(rawPodcastId) ? rawPodcastId : null;
  const rawNomineeProfileId = req.query.nominee_profile_id;
  const nomineeProfileId =
    typeof rawNomineeProfileId === "string" && UUID_RE.test(rawNomineeProfileId) ? rawNomineeProfileId : null;

  const supabase = createBackendSupabaseClient(req);

  try {
    // The DB RPC doesn't know about PostHog-sourced share counts, so
    // best_ratio/most_shared can't be expressed as its ORDER BY. Fetch the
    // whole candidate pool (ordered by recency, a reasonable base order) and
    // re-sort/paginate here once shares are merged in. DB-native modes
    // paginate at the source instead, fetching one extra row to derive
    // hasMore without a separate COUNT query.
    const rpcMode = isPostMergeSort ? "recent" : mode;
    const rpcLimit = isPostMergeSort ? POST_MERGE_CANDIDATE_POOL : limit + 1;
    const rpcOffset = isPostMergeSort ? 0 : offset;

    const [{ data, error }, sharesMap] = await Promise.all([
      supabase.rpc("get_nominations_momentum", {
        p_mode: rpcMode,
        p_window_days: days,
        p_limit: rpcLimit,
        p_podcast_id: podcastId,
        p_nominee_profile_id: nomineeProfileId,
        p_search: search,
        p_offset: rpcOffset,
      }),
      getSharesByPageMap(days),
    ]);

    if (error) {
      console.error("Error fetching nominations momentum:", error);
      return res
        .status(500)
        .json(errorResponse("load_nominations_momentum_failed", "Couldn't load nominations momentum. Please try again."));
    }

    let items = mergeShares(((data as NominationMomentumRow[]) ?? []).map(mapRow), sharesMap);
    let hasMore: boolean;

    if (mode === "best_ratio") {
      items = items.sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
      hasMore = items.length > offset + limit;
      items = items.slice(offset, offset + limit);
    } else if (mode === "most_shared") {
      items = items.sort((a, b) => b.sharesWindow - a.sharesWindow);
      hasMore = items.length > offset + limit;
      items = items.slice(offset, offset + limit);
    } else {
      hasMore = items.length > limit;
      items = items.slice(0, limit);
    }

    return res.status(200).json(successResponse({ mode, days, page, hasMore, items }));
  } catch (err) {
    console.error("Error fetching nominations momentum:", err);
    return res
      .status(500)
      .json(errorResponse("internal_error", "Something went wrong. Please try again."));
  }
}
