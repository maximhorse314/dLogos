"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import type { Stripe, StripeElements } from "@stripe/stripe-js";
import { loadStripeJs } from "@/lib/pledging/stripeJs";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { PLEDGE_TAKEOVER_COPY as COPY, pledgeAmountState, pledgeTermsPreview } from "@/lib/nominate/pledgeLogic";
import type { NominationBeneficiaryOption } from "../../_lib/beneficiary";
import s from "../nominate.module.css";

/** What the press needs from Stripe once the card form is up: Stripe.js and the form's `Elements`. */
export interface PledgePay {
  stripe: Stripe;
  elements: StripeElements;
}

const noopSubscribe = () => () => {};

/**
 * THE CARD FORM: Stripe's `<Elements>`, the card fields and the terms, the only module of the step
 * that imports Stripe. Its own chunk (`pledgeLazy.tsx`), so the step's shell (and the root list's
 * prefetch of it) carries no Stripe code: Stripe's modules and Stripe.js load when the card form
 * mounts (a signed-in or verified fan with the data in), behind `PledgeCardFieldsPulse`.
 *
 * `<Elements>` is in Stripe's deferred-intent mode (`mode: "setup"`, no client secret), so the
 * form is on screen before any pledge exists. The press stays with the step (`PledgeStepIsland`):
 * this hands it Stripe.js and the form's elements (`onPay`), and the step runs
 * `elements.submit()`, the vote and the chokepoint in the same order as before.
 */
export function PledgeCardForm({ onPay, ...fields }: Parameters<typeof PledgeCardFields>[0] & { onPay: (pay: PledgePay | null) => void }) {
  const { resolvedTheme } = useTheme();
  // The theme is only known in the browser: the server (and hydration) render the light card form.
  const themeReady = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const flowIsDark = themeReady && resolvedTheme === "dark";

  /*
   * Keyed on the theme alone; no client secret (the intent is created at the press).
   * `paymentMethodTypes` MUST match the SetupIntent `preparePledge` creates (card only): in
   * deferred mode Stripe confirms against the intent's own types.
   */
  const elementsOptions = {
    mode: "setup" as const,
    currency: "usd",
    paymentMethodTypes: ["card"],
    appearance: {
      theme: flowIsDark ? ("night" as const) : ("stripe" as const),
      variables: {
        colorPrimary: "#826bff",
        colorText: flowIsDark ? "#f1ecf7" : "#251633",
        colorDanger: flowIsDark ? "#ff9c93" : "#8f2323",
        fontFamily: "Author, Inter, system-ui, sans-serif",
        borderRadius: "12px",
      },
    },
  };

  return (
    <Elements stripe={loadStripeJs()} options={elementsOptions}>
      <HandPay onPay={onPay} />
      <PledgeCardFields {...fields} />
    </Elements>
  );
}

/** Hands the press Stripe.js and the elements once both are in, and takes them back on unmount. */
function HandPay({ onPay }: { onPay: (pay: PledgePay | null) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  useEffect(() => {
    if (!stripe || !elements) return;
    onPay({ stripe, elements });
    return () => onPay(null);
  }, [stripe, elements, onPay]);
  return null;
}

/* ── The card fields (one screen since 2026-10-07, D6) ─────────── */

/**
 * Stripe's card fields and the terms the press affirms, rendered INSIDE the amount step, within
 * `PledgeCardForm`'s `<Elements>` (deferred-intent mode: no client secret until the press).
 * It does not own the press: the flow runs `elements.submit()`, the identity gate and the
 * chokepoint (`prepareAndCommitPledge`), so this component cannot reorder the money path.
 *
 * THE TERMS ARE THE HASHED CLAUSES, NOT A PARAPHRASE. `pledgeTermsPreview` composes the
 * same `PLEDGE_CONSENT_CLAUSES` strings the server hashes, in the same order, with the
 * charge clause stating the 90-day window instead of a date the client would have to
 * guess (S23). The server's own sentence, with the row's date, is what is recorded.
 */
export function PledgeCardFields({
  amountCents,
  beneficiary,
  isPublic,
  onReady,
}: {
  amountCents: number | null;
  beneficiary: NominationBeneficiaryOption | null;
  isPublic: boolean;
  /** Fires once the PaymentElement has rendered, so the press can stop holding. */
  onReady?: () => void;
}) {
  const amount = pledgeAmountState(amountCents);
  /* Stripe's iframe grows as it loads: its box is reserved and boned until it says it is ready. */
  const [ready, setReady] = useState(false);
  const terms =
    amount.valid && beneficiary
      ? pledgeTermsPreview({
          amountCents: amount.amountCents,
          beneficiaryName: beneficiary.organization.name,
          beneficiaryEin: beneficiary.organization.ein,
          isPublic,
        })
      : null;

  return (
    <div className={s.pledgePayFrame} data-testid="pledge-card-fields">
      <div className={s.pledgeCardBox}>
        {ready ? null : <Bone className={s.pledgeCardBone} />}
        <PaymentElement
          options={{ layout: "tabs" }}
          onReady={() => {
            setReady(true);
            onReady?.();
          }}
        />
      </div>

      {/* Always the panel, so the card keeps its height: with no amount or no cause there are no
          terms to read yet, and the panel says which is missing. */}
      <details className={s.pledgeTermsBlock}>
        <summary className={s.pledgeTermsSummary}>{COPY.payTerms}</summary>
        {terms ? (
          <div className={s.pledgeTermsText} data-testid="pledge-terms-preview">
            <p>{terms.lead}</p>
            {terms.groups.map((group) => (
              <div key={group.heading}>
                {/* The heading strings end in a colon because they are also lines of the hashed
                    consent text (buildPledgeConsentText); drop it only here, where it is a heading. */}
                <h3>{group.heading.replace(/:$/, "")}</h3>
                <ul>
                  {group.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
            <p>
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline">
                {COPY.termsFull}
              </a>
            </p>
          </div>
        ) : (
          <div className={s.pledgeTermsText}>
            <p>{beneficiary ? COPY.payTermsNeedAmount : COPY.payTermsNeedBeneficiary}</p>
          </div>
        )}
      </details>
    </div>
  );
}
