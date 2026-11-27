"use client";

import { Elements } from "@stripe/react-stripe-js";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { loadStripeJs } from "@/lib/pledging/stripeJs";
import { elementsAppearance } from "../../../_lib/stripe";
import { PledgeCardUpdateForm } from "./PledgeCardUpdateForm";

/**
 * The card form inside Stripe Elements: `UpdateCard` loads this module only once the card update is
 * prepared, so Stripe's React bindings never load with the screen (services.md §0, "Heavy SDKs load on
 * use"); Stripe.js itself is `/pure`, fetched when Elements mounts.
 */
export function CardUpdatePayment({ preparedIntent, theme, onSaved }: { preparedIntent: PreparedPledgeIntent; theme: string | undefined; onSaved: () => void }) {
  return (
    <Elements stripe={loadStripeJs()} options={{ clientSecret: preparedIntent.client_secret, appearance: elementsAppearance(theme) }}>
      <PledgeCardUpdateForm onSaved={onSaved} />
    </Elements>
  );
}
