// Home/landing metrics handlers (lib/load-home.ts, lib/load-podcasts.ts).
import type { RpcHandler } from "./registry";
import { eq } from "./helpers";

/** [{podcasts, speakers, nominations, votes}] - the landing page counters. */
export const getGlobalMetrics: RpcHandler = (store) => {
  const sigs = store.table("nomination_signatures");
  const nominations = new Set(
    sigs.map((s) => `${s.podcast_id}|${s.nominee_profile_id ?? s.x_handle}`),
  );
  const speakers = store.table("profiles").filter((p) => p.profile_type === "reserved");
  return [
    {
      podcasts: store.table("podcasts").length,
      speakers: speakers.length,
      nominations: nominations.size,
      votes: sigs.length,
    },
  ];
};

/**
 * Per-x_handle activity rollup: [{x_handle, pledge_amount, podcasts_count,
 * votes_count}], one row per input handle, order preserved (the real
 * function uses WITH ORDINALITY for the same reason).
 *
 * Used by GET /api/v2/kols/favorites/[userId] to enrich each favorited
 * speaker's card. The nominate flow's Favorites tab depends on this route
 * not throwing. petitions/pledges have no demo fixtures, so pledge_amount
 * is always 0 here; podcasts_count/votes_count come from nomination_signatures,
 * which is the source of truth in this codebase (podcast_nomination_votes,
 * what the real function reads, is the deprecated table).
 */
export const getUserActivityMetrics: RpcHandler = (store, args) => {
  const handles = Array.isArray(args.p_x_handles) ? (args.p_x_handles as string[]) : [];
  const sigs = store.table("nomination_signatures");
  return handles.map((x_handle) => {
    const own = sigs.filter((s) => s.x_handle === x_handle);
    return {
      x_handle,
      pledge_amount: 0,
      podcasts_count: new Set(own.map((s) => s.podcast_id)).size,
      votes_count: own.length,
    };
  });
};

/** Per-podcast engagement rollup: [{podcast_id, followers_count, nominations_count, votes_count}]. */
export const getPodcastEngagementMetrics: RpcHandler = (store, args) => {
  const ids = Array.isArray(args.p_podcast_ids) ? args.p_podcast_ids : [];
  const sigs = store.table("nomination_signatures");
  const favorites = store.table("podcast_favorites");
  return ids.map((id) => {
    const podSigs = sigs.filter((s) => eq(s.podcast_id, id));
    return {
      podcast_id: id,
      followers_count: favorites.filter((f) => eq(f.podcast_id, id)).length,
      nominations_count: new Set(podSigs.map((s) => s.nominee_profile_id ?? s.x_handle)).size,
      votes_count: podSigs.length,
    };
  });
};
