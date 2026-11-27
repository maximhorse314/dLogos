import type { NextApiRequest, NextApiResponse } from "next";
import Stripe from "stripe";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import { STRIPE_API_VERSION } from "@/lib/pledging/stripe";
import { getBaseUrl } from "@/utils/url-helpers";

/**
 * Prototype-only Stripe Checkout for the debate page.
 *
 * Builds a one-off Checkout Session for backing a specific side of a debate.
 * Unlike the nomination boost endpoint, this writes no DB rows — the debate
 * is a static prototype, so the session metadata is the only record produced.
 *
 * Distinct from boost-checkout in three ways:
 *   1. Copy says "Backing <Speaker>", never "Boost".
 *   2. Description spells out the 70/20/5/5 payout split inline.
 *   3. Product image is the speaker's photo (so backers see whose corner
 *      they're stepping into on the Checkout page itself).
 */

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: STRIPE_API_VERSION,
});

const PayoutSplitSchema = z.object({
  winnersPct: z.number().int().min(0).max(100),
  beneficiaryPct: z.number().int().min(0).max(100),
  podcasterPct: z.number().int().min(0).max(100),
  platformPct: z.number().int().min(0).max(100),
});

const StakeCheckoutSchema = z.object({
  debateId: z.string().min(1),
  side: z.enum(["A", "B"]),
  amountCents: z.number().int().min(100).max(100_000_00),
  motion: z.string().min(1).max(280),
  speakerName: z.string().min(1).max(120),
  speakerImageUrl: z.string().url().optional(),
  beneficiaryName: z.string().min(1).max(120),
  payout: PayoutSplitSchema,
});

interface StakeCheckoutResponse {
  url: string;
  sessionId: string;
}

function isHttps(url: string | undefined): url is string {
  return typeof url === "string" && /^https:\/\//.test(url);
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<StakeCheckoutResponse | null>>
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    requireAuth: false,
    rateLimit: { maxRequests: 20, windowMs: 60_000 },
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const parsed = StakeCheckoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(
      errorResponse(`Invalid parameters: ${parsed.error.issues.map((i) => i.message).join(", ")}`)
    );
  }

  const {
    debateId,
    side,
    amountCents,
    motion,
    speakerName,
    speakerImageUrl,
    beneficiaryName,
    payout,
  } = parsed.data;

  // Build the redirect host from the inbound request so a stake initiated
  // on the worktree preview redirects back to the worktree preview (not the
  // hard-coded NEXT_PUBLIC_SITE_URL).
  const forwardedHost =
    (req.headers["x-forwarded-host"] as string | undefined) || req.headers.host;
  const forwardedProto =
    (req.headers["x-forwarded-proto"] as string | undefined) ||
    (forwardedHost?.includes("localhost") ? "http" : "https");
  const requestBaseUrl = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : getBaseUrl();

  const debatePath = `/prototypes/debate`;
  const successUrl = `${requestBaseUrl}${debatePath}?staked=${side}&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${requestBaseUrl}${debatePath}?stake=cancelled`;

  const amountUsd = Math.round(amountCents / 100);
  const description = [
    `Backing ${speakerName} on the motion: "${motion}".`,
    "",
    "If your side wins, the host who judged the debate distributes the pot:",
    `  • ${payout.winnersPct}% to winning backers (you get your stake back plus a pro-rata cut of the losing pot)`,
    `  • ${payout.beneficiaryPct}% to ${beneficiaryName}`,
    `  • ${payout.podcasterPct}% to the host who judged`,
    `  • ${payout.platformPct}% platform fee`,
    "",
    `${beneficiaryName} receives their share regardless of who wins. Bets lock when the debate begins.`,
  ].join("\n");

  const productImages = isHttps(speakerImageUrl) ? [speakerImageUrl] : [];

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      success_url: successUrl,
      cancel_url: cancelUrl,
      payment_method_types: ["card", "crypto"],
      submit_type: "pay",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: amountCents,
            product_data: {
              name: `Backing ${speakerName}`,
              description,
              ...(productImages.length > 0 ? { images: productImages } : {}),
            },
          },
        },
      ],
      custom_text: {
        after_submit: {
          message:
            `You're in ${speakerName}'s corner. The host judges the winner once the debate runs — we'll email you the payout outcome.`,
        },
      },
      billing_address_collection: "auto",
      metadata: {
        type: "debate_stake_prototype",
        debate_id: debateId,
        side,
        amount_cents: String(amountCents),
        speaker_name: speakerName,
      },
      payment_intent_data: {
        metadata: {
          type: "debate_stake_prototype",
          debate_id: debateId,
          side,
          speaker_name: speakerName,
        },
        description: `Backing ${speakerName} · $${amountUsd}`,
      },
    });

    if (!session.url) {
      return res
        .status(500)
        .json(errorResponse("Stripe did not return a checkout URL"));
    }

    return res
      .status(200)
      .json(successResponse({ url: session.url, sessionId: session.id }));
  } catch (error) {
    console.error("Error creating debate stake checkout session:", error);
    return res
      .status(500)
      .json(
        errorResponse("checkout_session_failed", "Couldn't start checkout. Please try again.")
      );
  }
}
