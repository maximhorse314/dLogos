// get_user_list: the speakers/KOL listing (lib/load-speakers.ts, /speakers,
// home trending strip). Profile rows enriched with live vote counts.
import type { RpcHandler } from "./registry";
import type { Row } from "../../store";
import { atLower, eq } from "./helpers";

export const getUserList: RpcHandler = (store, args) => {
  const sigs = store.table("nomination_signatures");
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString();

  const rows: Array<Row & { votes_count: number; votes_count_period: number; podcasts_count: number }> = store
    .table("profiles")
    .filter((p) => p.profile_type === "reserved" && p.x_handle)
    .map((p) => {
      const mine = sigs.filter(
        (s) => eq(s.nominee_profile_id, p.id) || atLower(s.x_handle) === atLower(p.x_handle),
      );
      return {
        ...p,
        votes_count: mine.length,
        votes_count_period: mine.filter((s) => String(s.created_at) >= weekAgo).length,
        // Distinct podcasts nominated on, as the real RPC's total_podcasts.
        podcasts_count: new Set(mine.map((s) => s.podcast_id)).size,
      };
    });

  const sortBy = String(args.sort_by ?? "popularity");
  rows.sort((a, b) => {
    if (sortBy === "votes_count") return b.votes_count - a.votes_count;
    if (sortBy === "votes_count_period") return b.votes_count_period - a.votes_count_period;
    return Number(b.x_follower_count ?? 0) - Number(a.x_follower_count ?? 0); // popularity
  });

  const perPage = Number(args.items_per_page) || rows.length;
  const page = Number(args.current_page) || 1;
  return rows.slice((page - 1) * perPage, page * perPage);
};

/**
 * KOL/profile activity feed (profiles/[username]/activity). Fires on profile
 * pages; the demo has no cross-entity activity worth synthesizing, so an empty
 * feed is the honest shape (the route maps over `data || []`).
 */
export const getKolActivityFeed: RpcHandler = () => [];
