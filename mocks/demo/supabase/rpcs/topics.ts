// get_topics_with_stats: topics filtered by podcast + speaker + type, with
// vote/comment counts computed live from topic_votes / topic_comments so
// phase-4 voting moves the numbers with zero extra machinery.
import type { RpcHandler } from "./registry";
import type { Row } from "../../store";
import { atLower, eq, toUserIdentity, withinDays } from "./helpers";

export const getTopicsWithStats: RpcHandler = (store, args) => {
  const speakerHandle = atLower(args.p_speaker_x_handle);
  const topics = store.table("topics").filter((t) => {
    if (args.p_nomination_id && !eq(t.nomination_id, args.p_nomination_id)) return false;
    if (args.p_podcast_id && !eq(t.podcast_id, args.p_podcast_id)) return false;
    if (args.p_speaker_profile_id && !eq(t.speaker_profile_id, args.p_speaker_profile_id)) return false;
    if (speakerHandle && atLower(t.speaker_x_handle) !== speakerHandle) return false;
    if (args.p_type && t.type !== args.p_type) return false;
    return true;
  });

  const votes = store.table("topic_votes");
  const comments = store.table("topic_comments");
  const profiles = store.table("profiles");

  const enriched: Row[] = topics.map((t) => {
    const tVotes = votes.filter((v) => eq(v.topic_id, t.id));
    const tComments = comments.filter((c) => eq(c.topic_id, t.id));
    const creator = profiles.find((p) => eq(p.id, t.creator_id)) ?? null;
    return {
      ...t,
      votes_count: tVotes.length,
      votes_count_period: withinDays(tVotes, Number(args.p_trending_days) || 30),
      comments_count: tComments.length,
      has_voted: false, // p_user_id is null on the anon demo path
      creator: creator ? toUserIdentity(creator) : null,
    };
  });

  // Mirrors production's get_topics_with_stats ordering (20260905035905_get_podcast_page_bundle.sql):
  // the sort's own metric first (recency-led sorts skip straight to recency),
  // then created_at DESC as a blanket recency tiebreak, then non-AI-suggested
  // topics preferred as a LATE tiebreak (not the leading term), then id as the
  // final, total-order tiebreak.
  const sort = String(args.p_sort ?? "most_upvoted");
  const recencyLed = sort === "newest" || sort === "most_recent";
  enriched.sort((a, b) => {
    if (!recencyLed) {
      const byMetric =
        sort === "trending"
          ? Number(b.votes_count_period) - Number(a.votes_count_period)
          : Number(b.votes_count) - Number(a.votes_count); // most_upvoted default
      if (byMetric !== 0) return byMetric;
    }
    const byRecency = String(b.created_at).localeCompare(String(a.created_at));
    if (byRecency !== 0) return byRecency;
    const byAi = Number(a.source === "ai") - Number(b.source === "ai"); // non-ai (0) before ai (1)
    if (byAi !== 0) return byAi;
    return String(a.id).localeCompare(String(b.id));
  });

  const offset = Number(args.p_offset) || 0;
  const limit = Number(args.p_limit) || enriched.length;
  return enriched.slice(offset, offset + limit);
};
