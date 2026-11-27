import { useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { ChevronLeft } from "lucide-react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useUserPledgeDetail } from "@/hooks/usePledges";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";
import { formatCents } from "@/lib/pledging/shared";
import { formatPledgeExpiry } from "@/components/pledges/pledgeWindow";
import { pledgeActions } from "@/components/pledges/pledgeActions";
import { postPledgeWrite } from "@/components/pledges/authedFetch";
import {
  PLEDGE_COMPLETE_PAGE_COPY,
  PLEDGE_DASHBOARD_COPY,
} from "@/components/pledges/pledgeSurfaceCopy";
import {
  PLEDGE_OUTCOME_COPY,
  resolvePledgeOutcome,
  type PledgeOutcome,
} from "@/components/pledges/pledgeOutcome";
import { toast as sonnerToast } from "sonner";

/**
 * F3. LAZILY MEMOIZED, NOT MODULE SCOPE. This file is where that defect came from, and "not copied into
 * the new page" is not "fixed" — so it is fixed here too, with the same helper five lines of intent
 * away in `update-card.tsx`. At module scope `loadStripe` fires a request to Stripe when the chunk
 * loads, for every visitor including one who never reaches the form, and it evaluates a non-null
 * assertion on an env var at import time. One promise per browser session either way.
 */
let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");
  }
  return stripePromise;
}

/**
 * One paint per tone, so a state cannot be given a colour that contradicts its sentence. Emerald is
 * reachable only from the `positive` tone; this panel used to be emerald for everything, including a
 * revoked pledge.
 */
const OUTCOME_TONE: Record<PledgeOutcome["tone"], string> = {
  positive: "border-emerald-500/20 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300",
  pending: "border-violet-500/20 bg-violet-500/8 text-violet-700 dark:text-violet-300",
  attention: "border-amber-500/20 bg-amber-500/[0.06] text-amber-700 dark:text-amber-300",
  settled: "border-gray-300 bg-gray-50 text-gray-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300",
};

/**
 * F12. Through the ONE write helper, which owns the bearer, the token resolution and the envelope rule.
 * This used to take an `accessToken` argument and compose its own headers, which meant the page resolved
 * the token in its effect and this function could not be called from anywhere else.
 */
async function postRetryIntent(pledgeId: string): Promise<PreparedPledgeIntent> {
  return postPledgeWrite<PreparedPledgeIntent>(`/api/v2/pledges/${pledgeId}/retry`);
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
  const { waitForPledgeConfirmation } = usePodcastPledge(pledge.podcast_id);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!stripe || !elements) return;

    setIsSubmitting(true);
    setError(null);

    const result = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });

    if (result.error) {
      setError(result.error.message ?? "Payment failed");
      setIsSubmitting(false);
      return;
    }

    const updatedPledge = await waitForPledgeConfirmation(preparedIntent.pledge_id);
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

export default function CompletePledgePage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const pledgeId = typeof router.query.id === "string" ? router.query.id : null;
  const { pledge, isLoading } = useUserPledgeDetail(pledgeId);
  const [preparedIntent, setPreparedIntent] = useState<PreparedPledgeIntent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  /**
   * A ref, not state. As state this latch was a dependency of the very effect
   * that set it, so the effect re-ran, its cleanup flipped `cancelled` on the
   * request already in flight, and both the `catch` and the `finally` below were
   * skipped: a failed prepare left the page on "Preparing secure payment" for
   * good and swallowed the reason. Nothing renders this, so a ref is the right
   * home and the effect no longer re-enters.
   */
  const hasRequestedIntentRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    if (!pledgeId || !pledge || pledge.conditional_status !== "failed" || hasRequestedIntentRef.current) {
      return () => {
        cancelled = true;
      };
    }

    hasRequestedIntentRef.current = true;
    setIsPreparing(true);
    setLoadError(null);

    postRetryIntent(pledgeId)
      .then((intent) => {
        if (!cancelled) {
          setPreparedIntent(intent);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Failed to prepare retry");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsPreparing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pledge, pledgeId]);

  const showRetryState = pledge?.conditional_status === "failed" && pledge.send_later_amount_cents > 0;

  /**
   * The state pair, resolved once, shared with `PledgeConfirmedSummary` (Track C item 5). Null while
   * the pledge is still loading, which is what keeps the panel from flashing a state for a row nobody
   * has read yet.
   */
  const outcome = pledge
    ? resolvePledgeOutcome({
        status: pledge.status,
        conditionalStatus: pledge.conditional_status,
        reaffirmationRequiredAt: pledge.reaffirmation_required_at,
      })
    : null;
  /**
   * F4. THE HEADER IS DERIVED FROM THE SAME OUTCOME, and it used to be unconditional: "Complete later
   * pledge" over "Your bank needs you to finish the later charge in-session" rendered above a panel
   * saying the pledge was revoked, expired or already charged. The page instructed an action on a
   * pledge that had nothing left to do, and the two halves of the screen contradicted each other.
   *
   * Only the retry state gives an instruction. Everything else states what the page is FOR — reading
   * this pledge — and lets the outcome panel below carry what happened.
   */
  const header = showRetryState
    ? {
        title: PLEDGE_COMPLETE_PAGE_COPY.retryTitle(),
        blurb: PLEDGE_COMPLETE_PAGE_COPY.retryBlurb(),
      }
    : {
        title: PLEDGE_COMPLETE_PAGE_COPY.readTitle(),
        blurb: PLEDGE_COMPLETE_PAGE_COPY.readBlurb(),
      };

  const pageTitle = useMemo(() => {
    if (!pledge) return "Pledge | dLogos";
    return `${pledge.guest_name} on ${pledge.podcast_name} | dLogos`;
  }, [pledge]);

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
      </Head>

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <Link href="/pledges" className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ChevronLeft className="h-4 w-4" />
          Back to pledges
        </Link>

        <div className="space-y-2">
          <h1
            className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white"
            data-testid="complete-header"
          >
            {header.title}
          </h1>
          <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">{header.blurb}</p>
        </div>

        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Pledge summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading && <div className="text-sm text-muted-foreground">Loading pledge…</div>}

            {!isLoading && !pledge && (
              <div className="rounded-2xl border border-dashed border-gray-300 p-6 text-sm text-muted-foreground dark:border-white/10">
                We couldn&apos;t find that pledge.
              </div>
            )}

            {pledge && (
              <>
                <div className="rounded-2xl border border-[#FFCC5F]/20 bg-gradient-to-br from-[#FFCC5F]/10 to-transparent p-4">
                  <div className="text-base font-semibold text-gray-900 dark:text-white">
                    {pledge.guest_name} on {pledge.podcast_name}
                  </div>
                  <div className="mt-1 text-sm text-muted-foreground">{pledge.recipient_organization_name}</div>
                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Later amount</div>
                      <div className="mt-1 font-medium text-gray-900 dark:text-white">
                        {formatCents(pledge.send_later_amount_cents)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Expires</div>
                      {/*
                        P5-R7, and the formatter changed as well as the null handling: this cell ran
                        `formatDate`, which resolves in the reader's timezone, while every other
                        surface stating this same deadline runs the UTC-pinned consent formatter. A
                        fan west of UTC could read one day here and another on the dashboard for one
                        pledge.
                      */}
                      <div className="mt-1 font-medium text-gray-900 dark:text-white">
                        {formatPledgeExpiry(pledge.expires_at) ??
                          PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                      </div>
                    </div>
                  </div>
                </div>

                {/*
                  EVERY OTHER STATE USED TO COLLAPSE INTO ONE SENTENCE: "This pledge no longer needs
                  attention. You can manage it from your pledges dashboard." A fan who followed a
                  decline email past its cure deadline got that line and no explanation of what
                  happened to their money, and it was rendered in emerald over a revoked or expired
                  pledge.

                  `resolvePledgeOutcome` answers every admitted state pair with its own sentence and a
                  tone that does not contradict it, and the two states that carry a task point at the
                  surface that performs it.
                */}
                {!showRetryState && outcome && (
                  <div
                    data-pledge-outcome={outcome.kind}
                    className={`rounded-2xl border p-4 text-sm ${OUTCOME_TONE[outcome.tone]}`}
                  >
                    <div className="font-medium">{PLEDGE_OUTCOME_COPY[outcome.kind].headline}</div>
                    <div className="mt-1">{PLEDGE_OUTCOME_COPY[outcome.kind].detail}</div>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {/*
                        A card replacement is the cure for both of these, and it is gated on the
                        server's own flag rather than on the state, so a pledge the route would refuse
                        does not get a button.
                      */}
                      {(outcome.kind === "charge_failed" ||
                        outcome.kind === "needs_reaffirmation") &&
                        pledgeActions(pledge).can_update_card && (
                          <Link href={`/pledges/${pledge.id}/update-card`} className="underline">
                            Put a new card on file
                          </Link>
                        )}
                      <Link href={`/pledges?pledge=${pledge.id}`} className="underline">
                        See this pledge
                      </Link>
                    </div>
                  </div>
                )}

                {showRetryState && isPreparing && (
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-sm text-muted-foreground">
                    Preparing secure payment…
                  </div>
                )}

                {showRetryState && loadError && (
                  <div className="rounded-2xl border border-rose-500/20 bg-rose-500/8 p-4 text-sm text-rose-700 dark:text-rose-300">
                    {loadError}
                  </div>
                )}

                {showRetryState && preparedIntent && (
                  <Elements
                    stripe={getStripe()}
                    options={{
                      clientSecret: preparedIntent.client_secret,
                      appearance: {
                        /*
                         * F3. THE THEME FOLLOWS THE APP rather than pinning night. This page was
                         * dark-only on an app whose signed-out default is forced light, so the card
                         * form rendered as a black box on a cream page — and this is the file the
                         * update-card page was written not to copy, which is not the same as fixing it.
                         */
                        theme: resolvedTheme === "dark" ? "night" : "stripe",
                        variables: {
                          colorPrimary: "#826BFF",
                          ...(resolvedTheme === "dark"
                            ? { colorBackground: "#0e0b16", colorText: "#ffffff" }
                            : {}),
                          colorDanger: "#f87171",
                        },
                      },
                    }}
                  >
                    <RetryPaymentForm
                      preparedIntent={preparedIntent}
                      pledge={pledge}
                      onSuccess={() => {
                        void router.push("/pledges");
                      }}
                    />
                  </Elements>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
