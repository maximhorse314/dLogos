"use client";

import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { loadStripeJs } from "@/lib/pledging/stripeJs";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { formatPledgeMoney } from "@/lib/nominate/pledgeLogic";
import { BOOST_TAKEOVER_COPY as COPY, BOOST_TAKEOVER_LINES as LINES } from "@/lib/nominate/boostLogic";
import s from "../nominate.module.css";
import { PledgeNotice } from "./PledgeSteps";

/**
 * The boost's pay card, under the frame's pair chip (`BoostStepIsland`, loaded on Continue).
 * Stripe's own embedded Checkout rather than a PaymentElement, because a boost is a
 * customer-initiated charge today and Checkout already collects the email, takes the card and
 * issues the receipt.
 */
export interface BoostPayCardProps {
  amountCents: number;
  /**
   * The provider's options, one object per armed session (see `useBoostCommit`).
   * Null while nothing should be mounted.
   */
  checkoutOptions: { fetchClientSecret: () => Promise<string>; onComplete: () => void } | null;
  status: "idle" | "preparing" | "unavailable" | "ready" | "confirming" | "confirmed";
  /** A refusal to state, or null. */
  error: string | null;
  onRetry: () => void;
  onBack: () => void;
  /** Rally, for a fan who leaves the payment (refused, or waiting on the webhook). */
  rallyHref: string;
}

export function BoostPayCard({ amountCents, checkoutOptions, status, error, onRetry, onBack, rallyHref }: BoostPayCardProps) {
  return (
    <div className={s.stepCardPledge} data-testid="boost-pay-step">
      <h2 className={s.stepTitlePledge}>{COPY.payTitle}</h2>
      <p className={`${s.stepSub} ${s.stepSubLead}`}>{LINES.payLead(formatPledgeMoney(amountCents))}</p>

      {status === "confirming" ? (
        <PledgeNotice
          title={COPY.confirmingTitle}
          body={COPY.confirmingBody}
          testId="boost-confirming"
          action={
            <SiteLink className={s.btnSecondary} href={rallyHref} scroll={false}>
              {COPY.confirmingAction}
            </SiteLink>
          }
        />
      ) : status === "unavailable" ? (
        <PledgeNotice
          body={error ?? COPY.payRefusedBody}
          tone="warn"
          testId="boost-refused"
          action={
            <>
              <button type="button" className={s.btnSecondary} onClick={onRetry}>
                {COPY.payRetry}
              </button>
              <SiteLink className={s.btnQuiet} href={rallyHref} scroll={false}>
                {COPY.payRefusedAction}
              </SiteLink>
            </>
          }
        />
      ) : checkoutOptions ? (
        <div className={s.boostPayFrame} data-testid="boost-checkout-frame">
          {/* Stripe's form grows as it loads: its box is reserved and boned until the session is live. */}
          <div className={s.boostCheckoutBox} aria-busy={status === "preparing" || undefined}>
            {status === "preparing" ? (
              <>
                <Bone className={s.pledgeCardBone} />
                <span className="sr-only" role="status">
                  {COPY.payPreparing}
                </span>
              </>
            ) : null}
            <EmbeddedCheckoutProvider stripe={loadStripeJs()} options={checkoutOptions}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          </div>
        </div>
      ) : null}

      <p className={s.pledgeTermsText}>{COPY.payProcessor}</p>

      {status !== "confirming" && status !== "confirmed" ? (
        <div className={s.stepActions}>
          <button type="button" className={s.btnGhost} onClick={onBack}>
            {COPY.payBack}
          </button>
        </div>
      ) : null}
    </div>
  );
}
