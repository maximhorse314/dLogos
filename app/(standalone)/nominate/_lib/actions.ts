"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { AppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService, type Outcome } from "@/lib/services/callService";
import { pledgeDisplayName } from "@/lib/nominate/pledgeLogic";
import { castBackerVote, castPrivateVote, castPublicVote, ipHashOf, setSignatureComment, type Pair, type RecordedVote } from "@/services/votes";
import { findNominationShareAlias } from "@/services/shareLinks";
import type { VoteData } from "@/app/_shared/votes/actions";
import { afterNewVote } from "@/app/_shared/votes/effects";
import { resolvePair } from "@/services/nominations";

/**
 * THE FLOW'S OWN WRITES (docs/routes/nominate.md): the vote a pledge or boost stands on, and the
 * words on a vote that exists. The plain vote is the shared `castVoteAction`
 * (`app/_shared/votes/actions.ts`). Identity: a pledge's vote is the Supabase-verified account's
 * (`auth: "fanToken"`), a boost's the identity cookie's; the retired signatures route's limits; the
 * pair re-resolved from its slugs.
 */

const SIGNATURES_ROUTE = "/api/v2/podcasts/[id]/nominations/[xHandle]/signatures";
const slug = z.string().min(1).max(200).regex(/^[a-z0-9][a-z0-9-]*$/);

/** The pair a flow step names by slugs (`nominations.resolvePair`, the one resolver), with the guest as a vote names it. */
async function pairOf(podcast: string, guest: string): Promise<{ pair: Pair; target: { slug: string; xHandle: string | null; handle: string | null } }> {
  const { data: resolved } = await callService(resolvePair, { podcastSlug: podcast, nominee: guest });
  if (!resolved) throw new AppError("nominee_unresolvable", { details: { podcast, guest } });
  const xHandle = resolved.nominee.x_handle;
  return {
    pair: { podcastId: resolved.podcastId, nomineeProfileId: resolved.nomineeProfileId },
    target: { slug: resolved.nominee.slug, xHandle, handle: xHandle ? xHandle.replace(/^@/, "").toLowerCase() : null },
  };
}

const BackingVoteInput = z.object({
  podcast: slug,
  guest: slug,
  kind: z.enum(["pledge", "boost"]),
  /** The names the fan typed; empty for a signed-in fan (their profile's are used). */
  firstName: z.string().max(100),
  lastName: z.string().max(100),
  /** The one public-name toggle: it governs this vote's listing and the money's alike (AR-1). */
  isPublic: z.boolean(),
  /** A pledge's vote is keyed to a Supabase-verified account (the pledge routes' proof). */
  accessToken: z.string().min(20).max(4096).nullable(),
});

/**
 * THE VOTE A PLEDGE OR BOOST STANDS ON, cast bare at the money step's press (a pledge backs a
 * nomination the fan voted for; the server's own gate refuses otherwise). A pledge's vote is the
 * verified backer's (`castBackerVote`: found by profile or address, its listing following the
 * pledge's choice); a boost's is the identity cookie's (a shallow sign-in is enough), public or
 * private as chosen. An existing vote is success, never a second one. Captured as the vote event.
 */
export async function castBackingVoteAction(raw: unknown): Promise<Envelope<VoteData>> {
  try {
    const asked = (raw ?? {}) as { kind?: unknown; accessToken?: unknown };
    const pledge = asked.kind === "pledge";
    const { input, viewer, fanId, ip } = await guard(raw, {
      schema: BackingVoteInput,
      auth: pledge ? "fanToken" : "viewer",
      token: asked.accessToken,
      limit: { key: SIGNATURES_ROUTE, max: 30 },
      messages: {
        invalid_input: "That vote couldn't be read. Please try again.",
        sign_in: pledge ? "Verify your email before we record your vote." : "Sign in to vote.",
      },
    });
    const { pair, target } = await pairOf(input.podcast, input.guest);
    const typed = { firstName: input.firstName.trim(), lastName: input.lastName.trim() };
    const ipHash = ipHashOf(ip);
    const signerId = pledge ? fanId : (viewer?.profile_id ?? null);

    const effects = async (r: Outcome<RecordedVote>) => {
      if (!r.ok) return { message: r.error.code === "vote_not_yours" ? "This vote belongs to another profile." : "We couldn't record your vote. Please try again." };
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.engage.quickVoteCreated, {
          podcast_id: pair.podcastId,
          nominee_slug: target.slug,
          ...(target.xHandle ? { x_handle: target.xHandle } : {}),
          surface: "nominate_flow",
          variant: input.kind,
          already_signed: !r.data.isNew,
        }),
      );
      if (r.data.isNew) afterNewVote({ pair, signatureId: r.data.id, source: "fan", signerId, nomineeXHandle: target.xHandle });
      const shareAlias = await callService(findNominationShareAlias, pair).then((a) => a.data, () => null);
      const data: VoteData = {
        signatureId: r.data.id,
        inviteCode: r.data.inviteCode,
        signatureNumber: r.data.signatureNumber,
        alreadySigned: !r.data.isNew,
        votedFor: { slug: target.slug, handle: target.handle, profileId: pair.nomineeProfileId },
        shareAlias,
      };
      return { data, message: r.data.isNew ? "Vote recorded." : "Your vote was already in." };
    };

    if (pledge) {
      return ok(await callService(castBackerVote, { pair, backerId: fanId!, typed, isPublic: input.isPublic, ipHash }, effects));
    }
    const signer = { profileId: viewer!.profile_id, email: viewer!.email, firstName: typed.firstName || "Supporter", lastName: typed.lastName, displayName: pledgeDisplayName(typed, input.isPublic) };
    const vote = { pair, signer, comment: null, ipHash, referrerCode: null };
    return ok(await callService(input.isPublic ? castPublicVote : castPrivateVote, vote, effects));
  } catch (error) {
    return toEnvelope(error);
  }
}

const CommentInput = z.object({
  podcast: slug,
  guest: slug,
  signatureId: z.string().uuid(),
  comment: z.string().max(1000),
  variant: z.enum(["voice", "pledge", "boost"]),
});

/** THE FAN'S WORDS on their own vote (a voice or voted entry, or after a pledge or boost). */
export async function saveVoteCommentAction(raw: unknown): Promise<Envelope<{ signatureId: string }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: CommentInput,
      auth: "viewer",
      limit: { key: `${SIGNATURES_ROUTE}/[signatureId]/comment`, max: 20 },
      messages: { invalid_input: "Your words couldn't be read. Please try again.", sign_in: "Sign in to add your voice." },
    });
    const { pair, target } = await pairOf(input.podcast, input.guest);
    const words = { pair, signatureId: input.signatureId, viewer: { profileId: viewer!.profile_id, email: viewer!.email }, comment: input.comment };
    const reply = await callService(setSignatureComment, words, (r) => {
      if (!r.ok) return { message: r.error.code === "not_found" ? "We couldn't find your vote to add this to." : "We couldn't save your words. Please try again." };
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.nominations.voteCommentSaved, { podcast_id: pair.podcastId, nominee_slug: target.slug, variant: input.variant, surface: "nominate_flow" }),
      );
      return { data: { signatureId: r.data.id }, message: "Thanks for adding your voice." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
