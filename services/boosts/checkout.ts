import type Stripe from "stripe";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { nominationBoosts as nb, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { getStripe } from "@/lib/pledging/stripe";
import { toHandle } from "@/services/profiles/identity";
import { isValidBoostAmountCents } from "@/lib/boost/constants";
import { resolveOgImage } from "@/services/shareCards/og";
import { pledgeRefusal } from "@/services/pledges/refusal";
import { nowIso, pgErrorCode } from "@/services/pledges/rows";

/** The wire body. The nominee is a person, named by profile id (the X handle is display only). */
const BoostCheckoutSchema = z.object({
  amount_cents: z.number().int().positive(),
  nominee_profile_id: z.string().uuid(),
  email: z.string().email().optional().nullable(),
  /** Embedded Checkout (a client secret, the payment stays in the page) instead of a hosted redirect. */
  embedded: z.boolean().optional(),
  /** Fallback booster identity for a shallow sign-in: attribution for display only. */
  profile_id: z.string().optional().nullable(),
  display_name: z.string().optional().nullable(),
});

export interface BoostCheckoutResponse {
  /** Hosted checkout: the redirect URL. Embedded: the client secret. Exactly one is set. */
  url?: string;
  client_secret?: string;
  session_id: string;
  boost_id: string;
}

export interface StartBoostCheckoutInput {
  podcastId: string;
  body: unknown;
  /** The signed-in booster, asked after the body is valid; null when there is none (boosting is allowed anonymously). */
  authProfile: () => Promise<string | null>;
  /** Where Stripe sends a hosted checkout back to (the request's own host, so a preview returns to itself). */
  requestBaseUrl: string;
}

const GUEST = { id: profiles.id, slug: profiles.slug, firstName: profiles.firstName, lastName: profiles.lastName, xHandle: profiles.xHandle, imageUrl: profiles.imageUrl };

/**
 * START A BOOST: the pending `nomination_boosts` row first (a stable id for the metadata), then a
 * Stripe Checkout Session, embedded or hosted, with the same line item and metadata either way so
 * the webhook (`checkout.session.completed`, `metadata.type === 'nomination_boost'`) resolves the
 * boost the same way. `paid` is written by the webhook alone. The booster is attributed by session,
 * else by the payment email, else by the client's profile id (display only). The core takes the
 * Stripe client. A failed Stripe call marks the row `failed` before throwing.
 */
export async function startBoostCheckoutWith(db: Db, stripe: Stripe, input: StartBoostCheckoutInput): Promise<BoostCheckoutResponse> {
  const parsed = BoostCheckoutSchema.safeParse(input.body);
  if (!parsed.success) throw pledgeRefusal("invalid_input", { issues: parsed.error.issues.map((i) => i.message) });
  const { amount_cents: amountCents, nominee_profile_id: nomineeProfileIdParam, email: rawEmail, embedded, profile_id: clientProfileId, display_name: clientDisplayName } = parsed.data;
  if (!isValidBoostAmountCents(amountCents)) throw pledgeRefusal("invalid_input", { field: "amount_cents" });

  let profileId: string | null = null;
  try {
    profileId = await input.authProfile();
  } catch {
    profileId = null;
  }
  if (!profileId && rawEmail) {
    const [byEmail] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, rawEmail)).limit(1);
    if (byEmail) profileId = byEmail.id;
  }
  if (!profileId && clientProfileId) profileId = clientProfileId;

  const [podcast] = await db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, imageUrl: podcasts.imageUrl }).from(podcasts).where(eq(podcasts.id, input.podcastId)).limit(1);
  if (!podcast) throw pledgeRefusal("podcast_not_found");

  const [guest] = await db.select(GUEST).from(profiles).where(eq(profiles.id, nomineeProfileIdParam)).limit(1);
  if (!guest) throw pledgeRefusal("nominee_not_found");
  const nomineeProfileId = guest.id;
  // The row's `x_handle` is display data copied from the profile (the canonical `@lowercase` its CHECK wants).
  const displayHandle = toHandle(guest.xHandle);

  const guestName = [guest.firstName, guest.lastName].filter(Boolean).join(" ").trim() || displayHandle || guest.slug;
  const guestImageUrl = guest.imageUrl ?? null;

  // The nomination's stored vote card when it exists (slug-keyed, checked on storage), else the avatar and the artwork.
  const card = guest.slug ? (await resolveOgImage(db, { ref: { page: "nomination", ids: { podcast: podcast.slug, person: guest.slug } } })).image : null;
  const productImages = (card?.request ? [card.url] : [guestImageUrl, podcast.imageUrl]).filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).slice(0, 2);

  let boostId: string;
  try {
    const [row] = await db
      .insert(nb)
      .values({
        podcastId: podcast.id,
        nomineeProfileId,
        xHandle: displayHandle,
        profileId,
        email: rawEmail ?? null,
        amountCents,
        currency: "usd",
        status: "pending",
        metadata: { podcast_slug: podcast.slug, podcast_name: podcast.name, guest_name: guestName, booster_name: clientDisplayName?.trim() || null },
      })
      .returning({ id: nb.id });
    boostId = row.id;
  } catch (error) {
    // 42P01: the table is not migrated on this environment yet.
    if (pgErrorCode(error) === "42P01") throw pledgeRefusal("boost_not_configured", undefined, error);
    throw error;
  }

  const guestPagePath = guest
    ? `/podcasts/${podcast.slug}/guests/${encodeURIComponent(guest.slug)}`
    : `/podcasts/${podcast.slug}/guests/${encodeURIComponent((displayHandle ?? "").replace(/^@/, ""))}`;
  const markFailed = () => db.update(nb).set({ status: "failed", updatedAt: nowIso() }).where(eq(nb.id, boostId));

  let session: Stripe.Checkout.Session;
  try {
    const commonParams: Stripe.Checkout.SessionCreateParams = {
      mode: "payment",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: amountCents,
            product_data: {
              name: `Boost ${guestName} on ${podcast.name}`,
              description: `100% of your boost funds paid ads, promoted posts, and content to bring ${guestName} on ${podcast.name}. No platform fees.`,
              ...(productImages.length > 0 ? { images: productImages } : {}),
            },
          },
        },
      ],
      metadata: {
        type: "nomination_boost",
        boost_id: boostId,
        podcast_id: podcast.id,
        podcast_slug: podcast.slug,
        nominee_profile_id: nomineeProfileId ?? "",
        x_handle: displayHandle ?? "",
        amount_cents: String(amountCents),
        profile_id: profileId ?? "",
      },
      payment_intent_data: {
        metadata: { type: "nomination_boost", boost_id: boostId, podcast_id: podcast.id, nominee_profile_id: nomineeProfileId ?? "", x_handle: displayHandle ?? "" },
        description: `Boost: ${guestName} on ${podcast.name}`,
      },
      ...(rawEmail ? { customer_email: rawEmail } : {}),
    };
    session = await stripe.checkout.sessions.create(
      embedded
        ? {
            ...commonParams,
            // API 2026-03-25.dahlia renamed "embedded" to "embedded_page"; the stripe@18 types lag.
            ui_mode: "embedded_page" as unknown as Stripe.Checkout.SessionCreateParams["ui_mode"],
            redirect_on_completion: "never",
            payment_method_types: ["card"],
          }
        : {
            ...commonParams,
            success_url: `${input.requestBaseUrl}${guestPagePath}?boost=success&session_id={CHECKOUT_SESSION_ID}&amount_cents=${amountCents}`,
            cancel_url: `${input.requestBaseUrl}${guestPagePath}?boost=cancelled`,
            payment_method_types: ["card", "crypto"],
            submit_type: "pay",
            custom_text: { after_submit: { message: "Thanks for boosting — we'll get the word out and notify you when this conversation happens." } },
            billing_address_collection: "auto",
          },
    );
  } catch (error) {
    await markFailed();
    throw error;
  }

  if (!(embedded ? session.client_secret : session.url)) {
    await markFailed();
    throw new Error("Stripe did not return a checkout session");
  }
  await db.update(nb).set({ stripeCheckoutSessionId: session.id, updatedAt: nowIso() }).where(eq(nb.id, boostId));
  return embedded
    ? { client_secret: session.client_secret ?? undefined, session_id: session.id, boost_id: boostId }
    : { url: session.url ?? undefined, session_id: session.id, boost_id: boostId };
}

export async function startBoostCheckout(db: Db, input: StartBoostCheckoutInput): Promise<BoostCheckoutResponse> {
  return startBoostCheckoutWith(db, getStripe(), input);
}
