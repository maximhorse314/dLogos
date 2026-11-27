"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { ChevronLeft } from "lucide-react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { formatCents } from "@/lib/pledging/shared";
import { formatPledgeExpiry } from "@/lib/pledges/pledgeWindow";
import { pledgeActions } from "@/lib/pledges/pledgeActions";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { PLEDGE_COMPLETE_PAGE_COPY, PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import { PLEDGE_OUTCOME_COPY, resolvePledgeOutcome, type PledgeOutcome } from "@/lib/pledges/pledgeOutcome";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useMounted } from "../../../_lib/mounted";
import { usePledgeDetail } from "../../../_lib/pledgeScreen";
import { retryPledgeChargeAction } from "../../../_lib/actions";
import { PledgeScreenSkeleton } from "../../../_components/PledgeScreenSkeleton";

/** The payment form and Stripe's React bindings: their own chunk, loaded once a retry is prepared (services.md §0). */
const RetryPayment = dynamic(() => import("./RetryPayment").then((m) => m.RetryPayment), { ssr: false, loading: () => <PreparingPayment /> });

/** The line while the retry is prepared, and while the form's code arrives: one box, so nothing moves between them. */
function PreparingPayment() {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-sm text-muted-foreground">Preparing secure payment…</div>;
}

/** One paint per tone, so a state cannot wear a colour that contradicts its sentence. */
const OUTCOME_TONE: Record<PledgeOutcome["tone"], string> = {
  positive: "border-emerald-500/20 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300",
  pending: "border-violet-500/20 bg-violet-500/8 text-violet-700 dark:text-violet-300",
  attention: "border-amber-500/20 bg-amber-500/[0.06] text-amber-700 dark:text-amber-300",
  settled: "border-gray-300 bg-gray-50 text-gray-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-300",
};

/**
 * Copy of `pages/pledges/[id]/complete.tsx` — completing a failed conditional
 * charge in-session (a PaymentIntent). Same reads and writes, through the same
 * chokepoints: the pledge detail (`usePledgeDetail`, the `/pledges` Server Action), the
 * retry intent (`retryPledgeChargeAction`, a Server Action over `services/pledges`), Stripe's
 * `confirmPayment`, and the webhook poll (`waitForPledgeConfirmation`, a Server Action
 * per look). The form, Stripe's React bindings and Stripe.js (`/pure`) load only
 * once a retry is prepared (`RetryPayment`). The title follows the pledge once it is read (`document.title`,
 * as the Pages `<Head>` did) — the server cannot read a private pledge.
 */
export function CompletePledge({ pledgeId }: { pledgeId: string }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const { pledge, isLoading } = usePledgeDetail(pledgeId);
  const mounted = useMounted();
  const loading = !mounted || isLoading;
  const [preparedIntent, setPreparedIntent] = useState<PreparedPledgeIntent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  /** A ref, not state: as state it re-ran the effect and cancelled its own request. */
  const hasRequestedIntentRef = useRef(false);

  const needsRetry = pledge?.conditional_status === "failed";
  useEffect(() => {
    let cancelled = false;
    if (!needsRetry || hasRequestedIntentRef.current) {
      return () => {
        cancelled = true;
      };
    }
    hasRequestedIntentRef.current = true;
    const run = async () => {
      setIsPreparing(true);
      setLoadError(null);
      try {
        const result = await retryPledgeChargeAction(await fanAccessToken(), pledgeId);
        if (cancelled) return;
        if (result.success) setPreparedIntent(result.data);
        else setLoadError(result.message || "Failed to prepare retry");
      } catch {
        if (!cancelled) setLoadError("Failed to prepare retry");
      } finally {
        if (!cancelled) setIsPreparing(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [needsRetry, pledgeId]);

  const showRetryState = pledge?.conditional_status === "failed" && pledge.send_later_amount_cents > 0;

  const outcome = pledge
    ? resolvePledgeOutcome({
        status: pledge.status,
        conditionalStatus: pledge.conditional_status,
        reaffirmationRequiredAt: pledge.reaffirmation_required_at,
      })
    : null;
  // F4: only the retry state gives an instruction; everything else states what the page is for.
  const header = showRetryState
    ? { title: PLEDGE_COMPLETE_PAGE_COPY.retryTitle(), blurb: PLEDGE_COMPLETE_PAGE_COPY.retryBlurb() }
    : { title: PLEDGE_COMPLETE_PAGE_COPY.readTitle(), blurb: PLEDGE_COMPLETE_PAGE_COPY.readBlurb() };

  const pageTitle = pledge ? `${pledge.guest_name} on ${pledge.podcast_name} | dLogos` : "Pledge | dLogos";
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  // Until the pledge is read: the screen's skeleton, fitted to it by the page's `fit` hole.
  if (loading) return <PledgeScreenSkeleton screen="complete" />;

  return (
    <div data-skeleton-target="pledge-screen" className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SiteLink
        href="/pledges"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        Back to pledges
      </SiteLink>

      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white" data-testid="complete-header">
          {header.title}
        </h1>
        <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">{header.blurb}</p>
      </div>

      <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">Pledge summary</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!pledge && (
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
                    <div className="mt-1 font-medium text-gray-900 dark:text-white">{formatCents(pledge.send_later_amount_cents)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Expires</div>
                    {/* P5-R7: the UTC-pinned consent formatter, or a statement that there is no date. */}
                    <div className="mt-1 font-medium text-gray-900 dark:text-white">
                      {formatPledgeExpiry(pledge.expires_at) ?? PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                    </div>
                  </div>
                </div>
              </div>

              {!showRetryState && outcome && (
                <div data-pledge-outcome={outcome.kind} className={`rounded-2xl border p-4 text-sm ${OUTCOME_TONE[outcome.tone]}`}>
                  <div className="font-medium">{PLEDGE_OUTCOME_COPY[outcome.kind].headline}</div>
                  <div className="mt-1">{PLEDGE_OUTCOME_COPY[outcome.kind].detail}</div>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {/* The cure for both, gated on the server's own flag. */}
                    {(outcome.kind === "charge_failed" || outcome.kind === "needs_reaffirmation") &&
                      pledgeActions(pledge).can_update_card && (
                        <SiteLink href={`/pledges/${pledge.id}/update-card`} className="underline">
                          Put a new card on file
                        </SiteLink>
                      )}
                    <SiteLink href={`/pledges?pledge=${pledge.id}`} className="underline">
                      See this pledge
                    </SiteLink>
                  </div>
                </div>
              )}

              {showRetryState && isPreparing && <PreparingPayment />}

              {showRetryState && loadError && (
                <div className="rounded-2xl border border-rose-500/20 bg-rose-500/8 p-4 text-sm text-rose-700 dark:text-rose-300">
                  {loadError}
                </div>
              )}

              {showRetryState && preparedIntent && (
                <RetryPayment
                  preparedIntent={preparedIntent}
                  pledge={pledge}
                  theme={resolvedTheme}
                  // Back to the dashboard once the webhook has confirmed the charge.
                  onSuccess={() => router.push("/pledges")}
                />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
