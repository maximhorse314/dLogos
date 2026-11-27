"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { AppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { xIdentityOf } from "@/lib/catalysts/xIdentity";
import { createBackendSupabaseClient, isAuthOutage } from "@/services/backendAuthService";
import { claimCatalyst, type ClaimAnswer } from "@/services/catalysts";
import { ipHashOf } from "@/services/votes";
import { afterNewVote } from "@/app/_shared/votes/effects";

/**
 * THE CLAIM ("Champion this conversation", docs/routes/catalyst-claim.md): the signed-in person
 * claims every open invite for the X handle they proved they own (`services/catalysts`
 * `claimCatalyst`). Needs the fan's Supabase access token (the identity cookie is never proof
 * here); the handle and the profile come from the verified user on the server. The retired claim
 * route's rate limit.
 *
 * Championing also counts as their vote: the claim casts it in the same transaction, on each
 * nomination it newly made theirs. Captured here, on the server: `catalyst_v1:claim_completed`, a
 * vote event per vote (surface `catalyst_claim`), and `catalyst_v1:claim_rejected` on any refusal.
 */

const ClaimInput = z.object({ token: z.string().min(20).max(4096), handle: z.string().max(64).nullable() });

const SIGN_IN_X = "Sign in with X to claim this.";
const FAILED = "We couldn't make you a champion just now. Please try again in a moment.";
const WON = "You're championing it. Your name is on the nomination now.";
const WON_VOTED = "You're championing it, and it counts as your vote.";
const ALREADY = "You already champion this.";

export async function claimCatalystAction(rawToken: unknown, rawHandle: unknown): Promise<Envelope<ClaimAnswer>> {
  const handle = typeof rawHandle === "string" ? rawHandle.slice(0, 64) : null;
  try {
    const { input, ip } = await guard(
      { token: rawToken, handle },
      { schema: ClaimInput, limit: { key: "/api/v2/catalysts/claim", max: 10 }, messages: { invalid_input: SIGN_IN_X } },
    );
    // The token is checked by Supabase Auth (`getUser(token)`, the demo seam's fake auth in demo mode);
    // Auth being down is "try again", never "sign in".
    const { data, error } = await createBackendSupabaseClient().auth.getUser(input.token);
    if (isAuthOutage(error)) throw Object.assign(new AppError("internal", { cause: error }), { userMessage: FAILED });
    const user = data.user;
    if (!user) throw Object.assign(new AppError("sign_in"), { userMessage: SIGN_IN_X });
    const identity = xIdentityOf(user);

    const reply = await callService(
      claimCatalyst,
      { identity, supabaseUserId: user.id, accountEmail: user.email ?? null, ipHash: ipHashOf(ip) },
      (r) => {
        if (!r.ok) {
          return { message: r.error.code === "not_invited" ? `There is nothing for ${identity?.handle ?? "this handle"} to champion yet.` : r.error.code === "internal" ? FAILED : undefined };
        }
        const newlyClaimed = r.data.nominations.filter((n) => n.newlyClaimed).length;
        const votesCounted = r.data.votes.length;
        for (const { target, vote } of r.data.votes) {
          const pair = { podcastId: target.podcast.id, nomineeProfileId: target.nominee.id };
          after(() =>
            captureServerEvent(ANALYTICS_EVENTS.engage.quickVoteCreated, {
              podcast_id: pair.podcastId,
              nominee_slug: target.nominee.slug,
              ...(target.nominee.x_handle ? { x_handle: target.nominee.x_handle } : {}),
              surface: "catalyst_claim",
              already_signed: !vote.isNew,
            }),
          );
          if (vote.isNew) afterNewVote({ pair, signatureId: vote.id, source: "catalyst", signerId: r.data.claimerId, nomineeXHandle: target.nominee.x_handle });
        }
        after(() => captureServerEvent(ANALYTICS_EVENTS.catalyst.claimCompleted, { handle, newly_claimed: newlyClaimed, votes_counted: votesCounted }));
        return {
          data: { handle: r.data.handle, pagePath: r.data.pagePath, newlyClaimed, votesCounted },
          message: votesCounted > 0 ? WON_VOTED : newlyClaimed > 0 ? WON : ALREADY,
        };
      },
    );
    return ok(reply);
  } catch (error) {
    const refused = toEnvelope(error);
    after(() => captureServerEvent(ANALYTICS_EVENTS.catalyst.claimRejected, { handle, reason: refused.error }));
    return refused;
  }
}
