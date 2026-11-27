"use server";

import { z } from "zod";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { pageRecentlyVotedNominations } from "@/services/nominations";
import { RecentVoteSlides, RECENT_VOTES_PAGE } from "../_components/sections/RecentVotesSection";
import { RECENT_VOTES, toRecentVoteCards } from "./gapLoaders";

/**
 * The carousel's next page of slides (`MoreSlides`): `guard` (a per-IP limit, the offset) → those
 * slides of the trending cards and how many cards there are, ONE statement
 * (`services/nominations` `pageRecentlyVotedNominations`, the page's own ranking: the same window and
 * limit) → the slides from `offset`. Null for a refused or failed request (the strip keeps what it has).
 */
const SLIDES = { schema: z.object({ offset: z.number().int().min(0).max(RECENT_VOTES.limit) }), limit: { key: "nomination-recent-votes", max: 60 } };

export async function loadRecentVotesSlides(offset: number) {
  try {
    const { input } = await guard({ offset }, SLIDES);
    const { data } = await callService(pageRecentlyVotedNominations, { ...RECENT_VOTES, offset: input.offset, count: RECENT_VOTES_PAGE });
    return RecentVoteSlides({ slides: toRecentVoteCards(data.rows), offset: Math.min(input.offset, data.total), total: data.total });
  } catch (error) {
    toEnvelope(error);
    return null;
  }
}
