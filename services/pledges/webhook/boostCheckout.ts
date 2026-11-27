import type Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { nominationBoosts as nb, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { RESEND_EVENTS } from "@/constants/resend";
import { submitSupporterEvent } from "@/services/opsRunner";
import { iso } from "@/services/discovery/rows";
import type { PaidBoostRow } from "../notifications";
import { nowIso } from "../rows";

/** A boost that just became paid: what its in-app row (`notifyBoostPaid`) and marketing sync need. */
export type PaidBoost = PaidBoostRow & { email: string | null; paidAt: string | null };

/**
 * `checkout.session.completed` for a boost: `pending -> paid` (or `failed` when Stripe says it is not
 * paid). Only the FIRST transition flips a still-pending row, so Stripe's retries match nothing.
 * Answers the boost when this delivery made it paid: the webhook's effects then write the in-app row
 * (`notifyBoostPaid`) and the marketing sync (`sendBoostedSupporterEvent`) off the response, each on
 * its own, never failing the webhook. A retry answers null, so nothing is sent twice.
 */
export async function handleBoostCheckoutCompleted(db: Db, { session }: { session: Stripe.Checkout.Session }): Promise<PaidBoost | null> {
  const metadata = session.metadata || {};
  if (metadata.type !== "nomination_boost" || !metadata.boost_id) return null;
  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id ?? null;
  const isPaid = session.payment_status === "paid";

  let boost: { id: string; email: string | null; nomineeProfileId: string | null; podcastId: string; profileId: string | null; paidAt: string | null; amountCents: number } | undefined;
  try {
    [boost] = await db
      .update(nb)
      .set({ status: isPaid ? "paid" : "failed", stripePaymentIntentId: paymentIntentId, paidAt: isPaid ? nowIso() : null, updatedAt: nowIso() })
      .where(and(eq(nb.id, metadata.boost_id), eq(nb.status, "pending")))
      .returning({ id: nb.id, email: nb.email, nomineeProfileId: nb.nomineeProfileId, podcastId: nb.podcastId, profileId: nb.profileId, paidAt: nb.paidAt, amountCents: nb.amountCents });
  } catch (error) {
    // Logged, answered 200: a rejected write cannot be fixed by Stripe redelivering it (the old handler's rule).
    console.error("Error updating nomination_boost after checkout:", error);
    return null;
  }
  if (!isPaid || !boost?.id) return null;
  return {
    id: boost.id,
    podcast_id: boost.podcastId ?? null,
    profile_id: boost.profileId ?? null,
    nominee_profile_id: boost.nomineeProfileId ?? null,
    amount_cents: boost.amountCents ?? null,
    email: boost.email,
    paidAt: boost.paidAt,
  };
}

/**
 * The `campaign.boosted` marketing sync for a boost that just became paid (best effort, the
 * webhook's effect): only with a known email and the full pair, the guest and the show read by id.
 */
export async function sendBoostedSupporterEvent(db: Db, paid: PaidBoost): Promise<void> {
  if (!paid.email || !paid.nominee_profile_id || !paid.podcast_id) return;
  const occurredAt = iso(paid.paidAt) ?? nowIso();
  const [[guest], [pod]] = await Promise.all([
    db.select({ slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, paid.nominee_profile_id)).limit(1),
    db.select({ name: podcasts.name, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, paid.podcast_id)).limit(1),
  ]);
  if (!guest?.slug || !pod?.slug || !pod?.name) return;
  await submitSupporterEvent({
    eventKey: RESEND_EVENTS.CAMPAIGN_BOOSTED,
    sourceId: `boosted:${paid.id}`,
    payload: {
      email: paid.email.toLowerCase(),
      userId: paid.profile_id ?? null,
      occurredAt,
      guest: { slug: guest.slug, name: [guest.firstName, guest.lastName].filter(Boolean).join(" ").trim() || guest.xHandle || guest.slug },
      podcast: { slug: pod.slug, name: pod.name },
    },
  });
}

/** `checkout.session.expired` for a boost: a still-pending row expires; anything else is left alone. */
export async function handleBoostCheckoutExpired(db: Db, { session }: { session: Stripe.Checkout.Session }): Promise<void> {
  const metadata = session.metadata || {};
  if (metadata.type !== "nomination_boost" || !metadata.boost_id) return;
  await db.update(nb).set({ status: "expired", updatedAt: nowIso() }).where(and(eq(nb.id, metadata.boost_id), eq(nb.status, "pending")));
}
