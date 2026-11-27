// Browse-surface handlers: podcast listing + landing-strip extras that fire
// on every page (sidebar/footer), kept demo-clean rather than erroring.
import type { RpcHandler } from "./registry";
import type { Row } from "../../store";
import { eq } from "./helpers";

/**
 * get_podcast_list(sort_by, period_days, items_per_page, current_page):
 * podcast rows + engagement counts, consumed directly as Podcast[] by
 * pages/api/v2/podcasts/index.ts.
 */
export const getPodcastList: RpcHandler = (store, args) => {
  const sigs = store.table("nomination_signatures");
  const periodDays = Number(args.period_days) || 30;
  const cutoff = new Date(Date.now() - periodDays * 86400_000).toISOString();

  const rows: Array<Row & { votes_count: number; votes_count_period: number }> = store
    .table("podcasts")
    .map((p) => {
      const podSigs = sigs.filter((s) => eq(s.podcast_id, p.id));
      return {
        ...p,
        votes_count: podSigs.length,
        votes_count_period: podSigs.filter((s) => String(s.created_at) >= cutoff).length,
        nominations_count: new Set(podSigs.map((s) => s.nominee_profile_id ?? s.x_handle)).size,
        followers_count: store.table("podcast_favorites").filter((f) => eq(f.podcast_id, p.id))
          .length,
        period_days: periodDays,
      };
    });

  const sortBy = String(args.sort_by ?? "popularity");
  rows.sort((a, b) => {
    if (sortBy === "votes_count") return b.votes_count - a.votes_count;
    if (sortBy === "votes_count_period") return b.votes_count_period - a.votes_count_period;
    if (sortBy === "created_at") return String(b.created_at).localeCompare(String(a.created_at));
    // popularity: no external popularity signal in demo, fall back to votes
    return b.votes_count - a.votes_count;
  });

  const perPage = Number(args.items_per_page) || rows.length;
  const page = Number(args.current_page) || 1;
  return rows.slice((page - 1) * perPage, page * perPage);
};

/** Landing pledge banner totals - the demo has no pledges, honest zeros. */
export const getRecentPledgeTotals: RpcHandler = () => {
  return [{ total_fans: 0, total_amount_cents: 0, total_pledges: 0 }];
};

/** Append a page view row and return the new count (route echoes it). */
export const incrementNominationPageViews: RpcHandler = (store, args) => {
  const views = store.table("nomination_page_views");
  const handle =
    typeof args.p_x_handle === "string" && args.p_x_handle
      ? args.p_x_handle.toLowerCase().replace(/^@?/, "@")
      : null;
  views.push({
    id: `demo-pv-${views.length + 1}`,
    podcast_id: args.p_podcast_id ?? null,
    nominee_profile_id: args.p_nominee_profile_id ?? null,
    x_handle: handle,
    created_at: new Date().toISOString(),
  });
  return views.filter(
    (v) =>
      eq(v.podcast_id, args.p_podcast_id) &&
      (handle ? String(v.x_handle ?? "").toLowerCase() === handle : true),
  ).length;
};
