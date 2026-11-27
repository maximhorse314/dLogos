import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { callService } from "@/lib/services/callService";
import { countVotesByHandle } from "@/services/votes";

/**
 * The votes an X account cast before it signed in (`votes.countVotesByHandle`, by the handle X just
 * proved), captured once a sign-in or an X link lands: an effect of the sign-in and X-link
 * actions, run in `after()`. Best-effort: `callService` reports a failed read.
 */
export async function confirmEarlierVotes(xHandle: string): Promise<void> {
  const { data } = await callService(countVotesByHandle, { xHandle }).catch(() => ({ data: null }));
  if (!data) return;
  await captureServerEvent(ANALYTICS_EVENTS.podcasts.voteConfirm, { user_id: data.profileId, x_handle: xHandle, vote_count: data.voteCount, source: "capture_unconfirmed_votes" });
}
