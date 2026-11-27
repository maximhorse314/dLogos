"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { AppError, ERRORS } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { castPrivateVote, castPublicVote, ipHashOf } from "@/services/votes";
import { findNominationShareAlias } from "@/services/shareLinks";
import { indexPerson } from "@/services/search";
import { pickPersonForVote } from "@/services/webPeopleSearch";
import { resolvePair } from "@/services/nominations";
import { getPodcastGate } from "@/services/podcasts";
import { afterNewVote } from "./effects";

/**
 * THE VOTE (docs/features/votes/architecture.md): a signature on a pair for the signed-in fan,
 * public unless they chose otherwise, with their words if they gave any (`services/votes`
 * `castPublicVote` / `castPrivateVote`). Shared by the nominate
 * flow, the play sections (Spin, Swipe), the onboarding deck and the vote resumed after an X or
 * Google sign-in, each naming its `surface`. Identity is the identity cookie, never an address from
 * the browser; the retired signatures route's rate limit; the pair re-resolved from its slugs.
 */

const SIGNATURES_ROUTE = "/api/v2/podcasts/[id]/nominations/[xHandle]/signatures";
const slug = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9-]*$/);

/** A profile already on dLogos that a web pick may be. */
export interface ExistingProfile {
  slug: string;
  name: string;
}

/**
 * A web pick that matched a PROFILE already on dLogos by name: nothing was created and no vote was
 * cast. The one failure that carries data: the candidates, so the step can say the profile exists
 * and, for a single match, offer to vote on it.
 */
export interface VoteNeedsReview {
  success: false;
  error: "needs_review";
  message: string;
  data: { existing: ExistingProfile[] };
}

const VoteInput = z
  .object({
    podcast: slug,
    guest: slug.nullable(),
    web: z.object({ searchId: z.string().uuid(), personKey: z.string().min(8).max(64) }).nullable(),
    comment: z.string().max(1000),
    firstName: z.string().max(100),
    lastName: z.string().max(100),
    username: z.string().max(100).nullable(),
    referrerCode: z.string().max(10).nullable(),
    /** A private vote is counted and never named (the nomination page's toggle); public by default. */
    isPublic: z.boolean().default(true),
    /** Where the vote was cast, on its analytics event: the nominate flow, a play section, the onboarding deck. */
    surface: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/).default("nominate_flow"),
  })
  .refine((v) => Boolean(v.guest || v.web), { message: "A guest or a web pick" });

export interface VoteData {
  signatureId: string;
  inviteCode: string | null;
  signatureNumber: number | null;
  alreadySigned: boolean;
  /** The profile the vote stands on: a web pick comes back as the row it was minted into. */
  votedFor: { slug: string; handle: string | null; profileId: string };
  /** The nomination's short link (minted with a first vote). */
  shareAlias: string | null;
}

/** THE VOTE: a signature on the pair for the signed-in fan, with their words if they gave any. */
export async function castVoteAction(raw: unknown): Promise<Envelope<VoteData> | VoteNeedsReview> {
  try {
    const { input, viewer, ip } = await guard(raw, {
      schema: VoteInput,
      auth: "viewer",
      limit: { key: SIGNATURES_ROUTE, max: 30 },
      messages: { invalid_input: "That vote couldn't be read. Please try again.", sign_in: "Sign in to vote." },
    });
    const signedIn = viewer!;
    // A web pick is minted into (or found as) a profile, but only for a show that exists, so a bad
    // show slug never leaves a minted, unvoted person behind. A picked speaker is named by slug.
    if (input.web && !(await callService(getPodcastGate, { slug: input.podcast })).data) {
      throw new AppError("nominee_unresolvable", { details: { podcast: input.podcast } });
    }
    const picked = input.web ? (await callService(pickPersonForVote, input.web)).data : null;
    if (picked?.kind === "existing") {
      return { success: false, error: "needs_review", message: ERRORS.needs_review.message, data: { existing: picked.existing } };
    }
    // The pair, by the one resolver (`nominations.resolvePair`): the show's slug and the person.
    const { data: resolved } = await callService(resolvePair, { podcastSlug: input.podcast, nominee: picked ? picked.person.id : (input.guest ?? "") });
    if (!resolved) throw new AppError("nominee_unresolvable", { details: { podcast: input.podcast, guest: input.guest } });
    const target = { id: resolved.nomineeProfileId, slug: resolved.nominee.slug, xHandle: resolved.nominee.x_handle };
    const web = input.web;
    if (picked?.created && web) {
      const row = picked.row;
      if (row) after(() => indexPerson(row));
      // Only a row really created: the engage picker's event, from the server.
      after(() => captureServerEvent(ANALYTICS_EVENTS.webPeopleSearch.nomineeCreated, { surface: input.surface, person_key: web.personKey, has_x_handle: Boolean(target.xHandle) }));
    }
    const pair = { podcastId: resolved.podcastId, nomineeProfileId: resolved.nomineeProfileId };
    const typedFirst = input.firstName.trim();
    const vote = {
      pair,
      signer: {
        profileId: signedIn.profile_id,
        email: signedIn.email,
        firstName: typedFirst || "Supporter",
        lastName: input.lastName.trim(),
        displayName: input.isPublic ? typedFirst || input.username?.trim() || "Supporter" : "Anonymous",
      },
      comment: input.comment.trim() || null,
      ipHash: ipHashOf(ip),
      referrerCode: input.referrerCode,
    };

    const reply = await callService(input.isPublic ? castPublicVote : castPrivateVote, vote, async (r) => {
      if (!r.ok) return { message: "We couldn't record your vote. Please try again." };
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.engage.quickVoteCreated, {
          podcast_id: pair.podcastId,
          nominee_slug: target.slug,
          ...(target.xHandle ? { x_handle: target.xHandle } : {}),
          surface: input.surface,
          already_signed: !r.data.isNew,
        }),
      );
      if (r.data.isNew) afterNewVote({ pair, signatureId: r.data.id, source: "fan", signerId: signedIn.profile_id, nomineeXHandle: target.xHandle });
      // The share step right after the vote sends the short link at once (a first vote mints it).
      const shareAlias = await callService(findNominationShareAlias, pair).then((a) => a.data, () => null);
      return {
        data: {
          signatureId: r.data.id,
          inviteCode: r.data.inviteCode,
          signatureNumber: r.data.signatureNumber,
          alreadySigned: !r.data.isNew,
          votedFor: { slug: target.slug, handle: target.xHandle?.replace(/^@/, "").toLowerCase() ?? null, profileId: target.id },
          shareAlias,
        },
        message: r.data.isNew ? "Vote recorded." : "You have already voted for this pairing. Your comment and share still count.",
      };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
