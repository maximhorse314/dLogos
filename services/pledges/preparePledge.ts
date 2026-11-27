import type Stripe from "stripe";
import type { Db } from "@/db/client";
import { getStripe } from "@/lib/pledging/stripe";
import { PodcastPledgeCreateSchema } from "@/schemas/podcast-pledge";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { calculateSplitAmountsFromPercentages, computePledgeEarmarkCents, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import { pickBeneficiary } from "@/lib/pledging/beneficiary";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { recordChargeAttemptIntent, reserveChargeAttempt } from "./attempts";
import { resolveBeneficiaries } from "./beneficiaryReads";
import { createOrUpdatePendingPledgeDraft, ensureStripeCustomerForProfile, fetchPodcastPledgeContext } from "./draft";
import { attachSetupIntentToDraft } from "./pledgeState";
import { pledgeRefusal } from "./refusal";
import { hasBackerVoted } from "./voteGate";

export interface PreparePledgeInput {
  podcastId: string;
  /** The verified backer, asked only once the gate is open; null when there is none. */
  backer: () => Promise<string | null>;
  /** The route's wire body (`PodcastPledgeCreateSchema`), validated here. */
  body: unknown;
  ipAddress: string | null;
  userAgent: string | null;
}

/**
 * PREPARE A PLEDGE: save a card, capture nothing, in the order that is the contract (S5, S6, S17):
 * the saving gate before any Stripe call (and before identity); validate; the vote gate (P5-R2) and
 * the nomination's beneficiary (D4); the draft row before anything exists at Stripe; the attempt
 * key reserved (a second submit of the same key gets the SetupIntent already made); the SetupIntent
 * created with `pledge_id` in its metadata and the key as its idempotency key; then bound to the
 * reservation and the draft. Always a SetupIntent (D1). The core takes the Stripe client.
 */
export async function preparePledgeWith(db: Db, stripe: Stripe, input: PreparePledgeInput): Promise<PreparedPledgeIntent> {
  const { podcastId } = input;
  const { savingEnabled } = await getPledgeGating(db);
  if (!savingEnabled) throw pledgeRefusal("pledge_saving_disabled");

  const profileId = await input.backer();
  if (!profileId) throw pledgeRefusal("sign_in");

  const validation = PodcastPledgeCreateSchema.safeParse(input.body);
  if (!validation.success) {
    // The amount is the one field a fan chose themselves, so it gets its own answer (O1).
    if (validation.error.issues.some((issue) => issue.path[0] === "total_amount_cents")) throw pledgeRefusal("pledge_amount_out_of_range");
    throw pledgeRefusal("invalid_input", { issues: validation.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`) });
  }
  const { total_amount_cents: totalAmountCents, split_now_percent: splitNowPercent, split_later_percent: splitLaterPercent, nominee_slug: nomineeSlug, is_public: isPublic, attempt_key: attemptKey } = validation.data;

  const context = await fetchPodcastPledgeContext(db, podcastId, nomineeSlug);
  // P5-R2: a pledge backs a nomination this fan has voted for, checked before any Stripe call or write.
  if (!context.nomineeProfileId) throw pledgeRefusal("pledge_nominee_required");
  if (!(await hasBackerVoted(db, { podcastId: context.podcastId, nomineeProfileId: context.nomineeProfileId, profileId }))) throw pledgeRefusal("pledge_vote_required");

  // D4: one of the beneficiaries an admin set for this nomination; anything else is refused.
  const beneficiaries = await resolveBeneficiaries(db, context.podcastId, context.nomineeProfileId);
  const beneficiary = pickBeneficiary(beneficiaries, validation.data.beneficiary_organization_id);

  const split = calculateSplitAmountsFromPercentages(totalAmountCents, splitNowPercent, splitLaterPercent);
  const { stripeCustomerId, profile } = await ensureStripeCustomerForProfile(db, stripe, profileId);
  const customerName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || null;

  // The draft exists before anything at Stripe does.
  const draft = await createOrUpdatePendingPledgeDraft(db, {
    podcastId: context.podcastId,
    podcastName: context.podcastName,
    podcastSlug: context.podcastSlug,
    nomineeProfileId: context.nomineeProfileId,
    guestXHandle: context.guestXHandle,
    guestName: context.guestName,
    profileId,
    totalAmountCents,
    splitNowPercent,
    splitLaterPercent,
    beneficiary,
    beneficiaries,
    stripeCustomerId,
    customerEmail: profile.email ?? null,
    customerName,
    isPublic,
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });
  const answer = (clientSecret: string): PreparedPledgeIntent => ({
    client_secret: clientSecret,
    pledge_id: draft.id,
    intent_type: "setup",
    expires_at: draft.expires_at as string,
    // The sentence the consent step will hash, handed over rather than recomposed.
    consent_text: (draft.consent_text_snapshot as string | null) ?? undefined,
  });

  // The key is claimed against our own draft, never a pledge id from the request.
  const reservation = await reserveChargeAttempt(db, { pledgeId: draft.id, purpose: "setup", attemptKey });
  if (reservation.reused && reservation.stripe_intent_id) {
    const existingIntent = await stripe.setupIntents.retrieve(reservation.stripe_intent_id);
    if (!existingIntent.client_secret) throw pledgeRefusal("intent_missing_client_secret");
    return answer(existingIntent.client_secret);
  }

  const feeCents = estimatePledgeFeeCents(totalAmountCents);
  // `pledge_id` is in the metadata from creation: the webhook resolves the pledge by it.
  const intent = await stripe.setupIntents.create(
    {
      customer: stripeCustomerId,
      usage: "off_session",
      description: context.guestXHandle ? `Supporting ${context.guestName} on ${context.podcastName}` : `Supporting ${context.podcastName}`,
      metadata: {
        type: "podcast_pledge",
        flow_phase: "setup_only",
        pledge_id: draft.id,
        podcast_id: podcastId,
        backer_id: profileId,
        nominee_profile_id: context.nomineeProfileId ?? "",
        guest_x_handle: context.guestXHandle ?? "",
        recipient_organization_id: beneficiary.organization.id,
        // From the draft: an inherited beneficiary has its assignment id only once the draft pinned it.
        beneficiary_assignment_id: String(draft.beneficiary_assignment_id ?? ""),
        split_now_percent: String(splitNowPercent),
        split_later_percent: String(splitLaterPercent),
        total_amount_cents: String(totalAmountCents),
        send_now_amount_cents: String(split.sendNowAmount),
        send_later_amount_cents: String(split.sendLaterAmount),
        fee_cents: String(feeCents),
        earmark_cents: String(computePledgeEarmarkCents(totalAmountCents, feeCents)),
        is_public: String(isPublic),
        attempt_key: attemptKey,
      },
      payment_method_types: ["card"],
    },
    { idempotencyKey: attemptKey },
  );
  if (!intent.client_secret) throw pledgeRefusal("intent_missing_client_secret");

  await recordChargeAttemptIntent(db, attemptKey, intent.id);
  await attachSetupIntentToDraft(db, draft.id, intent.id);
  return answer(intent.client_secret);
}

export async function preparePledge(db: Db, input: PreparePledgeInput): Promise<PreparedPledgeIntent> {
  return preparePledgeWith(db, getStripe(), input);
}
