"use client";

import { useState } from "react";
import { PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { CreditCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLEDGE_CARD_UPDATE_COPY } from "@/lib/pledges/pledgeSurfaceCopy";

/**
 * Copy of `components/pledges/PledgeCardUpdateForm.tsx`, unchanged.
 *
 * THE CARD FORM ON THE DECLINE-RECOVERY SCREEN (P5-R10).
 *
 * `POST /api/v2/pledges/[id]/update-card` has existed since P4 with ZERO client call sites, while
 * `copy.ts` told a fan they could update their card from the pledges page, the decline email rendered
 * a button for it, and the in-app notification repeated the offer. P4 downgraded the email's label and
 * asked the fan to reply instead, writing the revert into `copy.ts`: "WHEN P5 SHIPS THE SURFACE, this
 * sentence goes back to naming the page." This is that surface.
 *
 * WHAT IT DOES NOT DO, and each is a rule rather than an omission:
 *
 *  - IT WRITES NO NEW CONSENT. The hashed consent names amounts, an earmark, a charity and a
 *    deadline; it does not name a card. Swapping the instrument leaves every clause the backer
 *    affirmed intact, and writing a new consent row would imply the terms changed when they did not.
 *    The copy says so out loud, because a fan handing over a card is entitled to know what they are
 *    and are not agreeing to.
 *  - IT NEVER SAYS THE CARD FAILED. The decline code belongs to an issuer, we frequently cannot
 *    interpret it, and naming the wrong cause sends a fan to argue with the wrong party. That is the
 *    same rule `renderPledgeChargeFailed` follows, and it is why this form is reachable from a
 *    card-brand change too, where nothing failed at all.
 *  - IT CHARGES NOTHING. A SetupIntent stores an instrument. The button says so.
 */

interface PledgeCardUpdateFormProps {
  /** Rendered verbatim on success by the parent, so the form owns no page chrome. */
  onSaved: () => void | Promise<void>;
}

export function PledgeCardUpdateForm({ onSaved }: PledgeCardUpdateFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (!stripe || !elements) return;

    setBusy(true);
    setFailure(null);

    /**
     * `redirect: "if_required"` matches every other Stripe call in this codebase. A card that needs
     * 3DS is handled in a modal rather than by navigating away, which matters more here than
     * elsewhere: this page was reached from an email about a pledge, and a redirect out and back would
     * lose that context.
     */
    const result = await stripe.confirmSetup({ elements, redirect: "if_required" });

    if (result.error) {
      /**
       * Stripe's own message, because it is about the card the fan just typed and it is the only
       * party that knows. The fallback names a human rather than a code.
       */
      setFailure(result.error.message ?? PLEDGE_CARD_UPDATE_COPY.saveFailed());
      setBusy(false);
      return;
    }

    /**
     * NO POLLING FOR A WEBHOOK HERE, deliberately, and this is the one place this screen differs from
     * the pledge flow. `confirmSetup` succeeding means Stripe has the card; the webhook then attaches
     * it to the pledge. Waiting for that and reporting a lag as a failure is exactly the defect the
     * takeover fixes on its own path, and it would be worse here, because a fan told "we could not
     * save your card" would enter another one and end up with two.
     */
    await onSaved();
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-gray-200/70 bg-white p-3 dark:border-white/10 dark:bg-white/[0.02]">
        <PaymentElement options={{ layout: "tabs" }} />
      </div>

      {failure && (
        <p className="text-sm text-rose-600 dark:text-rose-300" role="alert">
          {failure}
        </p>
      )}

      <Button onClick={() => void submit()} disabled={!stripe || busy} className="w-full">
        {busy ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <CreditCard className="mr-2 h-4 w-4" />
        )}
        {PLEDGE_CARD_UPDATE_COPY.saveButton()}
      </Button>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {PLEDGE_CARD_UPDATE_COPY.reassurance()}
      </p>
    </div>
  );
}
