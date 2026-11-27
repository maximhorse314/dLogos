import type Stripe from "stripe";
import { isDemoMode } from "@/mocks/demo/flags";

export const STRIPE_API_VERSION = "2026-03-25.dahlia" as Stripe.StripeConfig["apiVersion"];

let realStripe: Stripe | null = null;

/**
 * Lazy Stripe factory - the Stripe seam for demo mode. Prod behavior is the
 * old module-level singleton (constructed once, same key + api version); demo
 * mode returns the in-memory fake so no key is needed and no request leaves
 * the box. Server-only: every importer of this module is an API route.
 *
 * Call sites converted so far: boost-checkout (the demo journey). The other
 * module-level `new Stripe(...)` routes (webhook, pledge*, refund,
 * charge-later, retry, debate-stake) still build their own client - convert
 * opportunistically (tracked in docs/tech-debt.md).
 */
export function getStripe(): Stripe {
  if (isDemoMode()) {
    // Lazy require keeps mocks/ out of the module graph unless the flag is on.
    const { createDemoStripe } = require("@/mocks/demo/boundaries/stripe");
    return createDemoStripe() as Stripe;
  }
  if (!realStripe) {
    // Required on first use: every page that reaches the pledges service would otherwise evaluate the
    // SDK at boot (its other importers take its types only).
    const { default: StripeClient } = require("stripe") as typeof import("stripe");
    realStripe = new StripeClient(process.env.STRIPE_SECRET_KEY!, {
      apiVersion: STRIPE_API_VERSION,
    });
  }
  return realStripe;
}
