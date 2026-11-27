import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";
import { isDemoMode } from "@/mocks/demo/flags";

let stripePromise: Promise<Stripe | null> | null = null;

/**
 * Stripe.js in the browser, the client twin of `./stripe.ts` `getStripe()`: one promise per
 * session, from `/pure` and only when first asked for (the default entry injects Stripe.js,
 * ~250 kB, the moment it is imported). Every card form and embedded checkout loads it here. In
 * demo mode it is the demo's fake (`mocks/demo/boundaries/stripeJs.ts`, its own chunk, never
 * loaded otherwise), so demo needs no publishable key and reaches no real host.
 */
export function loadStripeJs(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = isDemoMode()
      ? import("@/mocks/demo/boundaries/stripeJs").then((demo) => demo.createDemoStripeJs())
      : loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");
  }
  return stripePromise;
}
