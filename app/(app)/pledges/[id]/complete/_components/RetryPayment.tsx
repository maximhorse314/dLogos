"use client";

import { useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { toast as sonnerToast } from "sonner";
import { Button } from "@/components/ui/button";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";
import { formatCents } from "@/lib/pledging/shared";
import { loadStripeJs } from "@/lib/pledging/stripeJs";
import { elementsAppearance } from "../../../_lib/stripe";
import { waitForPledgeConfirmation } from "../../../_lib/pledgeScreen";

/**
 * The retry's payment form inside Stripe Elements: `CompletePledge` loads this module only once the
 * retry intent is prepared, so Stripe's React bindings never load with the screen (services.md §0,
 * "Heavy SDKs load on use"); Stripe.js itself is `/pure`, fetched when Elements mounts.
 */
export function RetryPayment({
  preparedIntent,
  pledge,
  theme,
  onSuccess,
}: {
  preparedIntent: PreparedPledgeIntent;
  pledge: PledgeContract;
  theme: string | undefined;
  onSuccess: (updatedPledge: PledgeContract) => void;
}) {
  return (
    <Elements stripe={loadStripeJs()} options={{ clientSecret: preparedIntent.client_secret, appearance: elementsAppearance(theme) }}>
      <RetryPaymentForm preparedIntent={preparedIntent} pledge={pledge} onSuccess={onSuccess} />
    </Elements>
  );
}

function RetryPaymentForm({
  preparedIntent,
  pledge,
  onSuccess,
}: {
  preparedIntent: PreparedPledgeIntent;
  pledge: PledgeContract;
  onSuccess: (updatedPledge: PledgeContract) => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!stripe || !elements) return;
    setIsSubmitting(true);
    setError(null);

    const result = await stripe.confirmPayment({ elements, redirect: "if_required" });
    if (result.error) {
      setError(result.error.message ?? "Payment failed");
      setIsSubmitting(false);
      return;
    }

    const updatedPledge = await waitForPledgeConfirmation(pledge.podcast_id, preparedIntent.pledge_id);
    if (!updatedPledge) {
      setError("We couldn't confirm your pledge yet. Please try again in a moment.");
      setIsSubmitting(false);
      return;
    }

    sonnerToast.success("Later pledge completed");
    onSuccess(updatedPledge);
    setIsSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <PaymentElement options={{ layout: "tabs" }} />
      </div>
      {error && <div className="text-sm text-rose-400">{error}</div>}
      <Button onClick={handleSubmit} disabled={!stripe || isSubmitting} className="w-full">
        {isSubmitting ? "Processing..." : `Pay ${formatCents(pledge.send_later_amount_cents)}`}
      </Button>
    </div>
  );
}

