// RPC handler registry. One handler per rpc name, implemented in the topical
// files in this directory and registered here. A handler is a small pure
// function reading/writing ONLY through the store. Shape-faithful,
// math-approximate: replicate what consumers destructure, not the SQL.
//
// An rpc with no handler throws at call time, and coverage.test.ts fails the
// build unless the name is either registered here or listed in
// OUT_OF_DEMO_SCOPE.ts with a reason. That test is the discipline.
//
// NOTE: handler modules import the RpcHandler type from this file, so the
// handler imports below MUST stay after the type export (circular-import safe
// because only types cross the cycle).
import type { DemoStore } from "../../store";

export type RpcHandler = (store: DemoStore, args: Record<string, unknown>) => unknown;

import {
  getPodcastNominationVotes,
  getNominationCountsV2,
  getPodcastNominationVotesCount,
  getNominationSharesCount,
  getNominationPageViews,
  getNominationSignerStats,
} from "./nominations";
import { getTopicsWithStats } from "./topics";
import { getPodcastActivityFeed, getUserActivityFeed } from "./activity";
import { getGlobalMetrics, getPodcastEngagementMetrics, getUserActivityMetrics } from "./metrics";
import { getUserList, getKolActivityFeed } from "./speakers";
import {
  getPodcastList,
  getRecentPledgeTotals,
  incrementNominationPageViews,
} from "./browse";
import { createNominationSignature, generateNominationInviteCode } from "./signing";
import {
  getCampaignWithCounts,
  createCampaignSignature,
  getCampaignRecentActivity,
  getCampaignSpeakers,
  getCampaignPodcastNominations,
  linkAnonymousNominationsToSignature,
} from "./campaigns";

export const RPC_HANDLERS: Record<string, RpcHandler> = {
  get_podcast_activity_feed: getPodcastActivityFeed,
  get_user_activity_feed: getUserActivityFeed,
  get_global_metrics: getGlobalMetrics,
  get_podcast_engagement_metrics: getPodcastEngagementMetrics,
  get_user_activity_metrics: getUserActivityMetrics,
  get_user_list: getUserList,
  get_kol_activity_feed: getKolActivityFeed,
  get_podcast_list: getPodcastList,
  get_recent_pledge_totals: getRecentPledgeTotals,
  increment_nomination_page_views: incrementNominationPageViews,
  create_nomination_signature: createNominationSignature,
  generate_nomination_invite_code: generateNominationInviteCode,
  get_campaign_with_counts: getCampaignWithCounts,
  create_campaign_signature: createCampaignSignature,
  get_campaign_recent_activity: getCampaignRecentActivity,
  get_campaign_speakers: getCampaignSpeakers,
  get_campaign_podcast_nominations: getCampaignPodcastNominations,
  link_anonymous_nominations_to_signature: linkAnonymousNominationsToSignature,
  get_podcast_nomination_votes: getPodcastNominationVotes,
  get_nomination_counts_v2: getNominationCountsV2,
  get_podcast_nomination_votes_count: getPodcastNominationVotesCount,
  get_nomination_shares_count: getNominationSharesCount,
  get_nomination_page_views: getNominationPageViews,
  get_nomination_signer_stats: getNominationSignerStats,
  get_topics_with_stats: getTopicsWithStats,
};
