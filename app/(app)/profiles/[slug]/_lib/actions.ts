"use server";

import { z } from "zod";
import { after } from "next/server";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listSpeakerCampaigns, removeCampaignSpeakerVote, voteForCampaignSpeaker as voteForCampaignSpeakerVote, type CampaignSpeakerVote } from "@/services/campaigns";

/**
 * The profile page's Server Actions: the speaker campaigns' votes (`services/campaigns`), each
 * `guard` + `callService` under its own rate limit and captured on the server (rule 13). The
 * page's delegated clicks (favourites, the episode shelf) run the shared actions from
 * `pageActions.ts`.
 */

const VOTE_FAILED = "Couldn't record your vote — please try again.";
const anonymousId = z.string().uuid();

const CampaignStateInput = z.object({ profileKey: z.string().trim().min(1).max(100).regex(/^[^@]+$/), anonymousId });

/**
 * Whether this browser already voted on each of the speaker's campaigns, and the counts
 * (`services/campaigns`). The voter is the browser's anonymous id, which only the browser holds;
 * it is no dLogos account.
 */
export async function loadCampaignVoteState(raw: unknown): Promise<Envelope<{ campaigns: { id: string; has_voted: boolean; vote_count: number }[] }>> {
  try {
    const { input } = await guard(raw, {
      schema: CampaignStateInput,
      limit: { key: "profile-campaigns", max: 20 },
      messages: { invalid_input: "We couldn't load the campaign votes." },
    });
    const reply = await callService(listSpeakerCampaigns, { username: input.profileKey, voter: { anonymousId: input.anonymousId } }, (r) =>
      r.ok
        ? { data: { campaigns: r.data.map(({ id, has_voted, vote_count }) => ({ id, has_voted: !!has_voted, vote_count })) } }
        : { message: "We couldn't load the campaign votes." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const CampaignVoteInput = z.object({
  campaignSlug: z.string().trim().min(1).max(200),
  speakerId: z.string().uuid(),
  anonymousId,
  vote: z.boolean(),
});

/** A campaign topic card's Vote / Voted (`services/campaigns`): a vote, or the vote taken back. */
export async function voteForCampaignSpeaker(raw: unknown): Promise<Envelope<CampaignSpeakerVote>> {
  try {
    const { input } = await guard(raw, {
      schema: CampaignVoteInput,
      limit: { key: "campaign-speaker-vote", max: 60 },
      messages: { invalid_input: VOTE_FAILED },
    });
    const { campaignSlug, speakerId, vote } = input;
    const target = { slug: campaignSlug, speakerId, voter: { anonymousId: input.anonymousId } };
    const reply = await callService(vote ? voteForCampaignSpeakerVote : removeCampaignSpeakerVote, target, (r) => {
      if (!r.ok) return { message: VOTE_FAILED };
      if (vote) after(() => captureServerEvent(ANALYTICS_EVENTS.campaigns.speakerUpvoted, { campaign_slug: campaignSlug, speaker_id: speakerId, surface: "profile_page" }));
      return { message: vote ? "Vote recorded." : "Vote removed." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
