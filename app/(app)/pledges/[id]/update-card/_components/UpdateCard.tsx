"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import dynamic from "next/dynamic";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { pledgeActions } from "@/lib/pledges/pledgeActions";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { prepareCardUpdateAction } from "../../../_lib/actions";
import { formatPledgeExpiry } from "@/lib/pledges/pledgeWindow";
import { PLEDGE_CARD_UPDATE_COPY, PLEDGE_DASHBOARD_COPY } from "@/lib/pledges/pledgeSurfaceCopy";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import { formatCents } from "@/lib/pledging/shared";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useMounted } from "../../../_lib/mounted";
import { usePledgeDetail } from "../../../_lib/pledgeScreen";
import { PledgeScreenSkeleton } from "../../../_components/PledgeScreenSkeleton";

/** The card form and Stripe's React bindings: their own chunk, loaded once the card update is prepared (services.md §0). */
const CardUpdatePayment = dynamic(() => import("./CardUpdatePayment").then((m) => m.CardUpdatePayment), { ssr: false, loading: () => <PreparingCard /> });

/** The line while the update is prepared, and while the form's code arrives: one box, so nothing moves between them. */
function PreparingCard() {
  return (
    <div className="rounded-2xl border border-gray-200/70 bg-gray-50 p-4 text-sm text-muted-foreground dark:border-white/10 dark:bg-white/[0.02]">
      {PLEDGE_CARD_UPDATE_COPY.preparing()}
    </div>
  );
}

/**
 * Copy of `pages/pledges/[id]/update-card.tsx` — the decline-recovery screen
 * (P5-R10): replacing the card on file for a pledge (a SetupIntent). Same
 * reads and writes through the same chokepoints: the pledge detail
 * (`usePledgeDetail`, the `/pledges` Server Action), the prepare (`prepareCardUpdateAction`, a
 * Server Action over `services/pledges`), Stripe's `confirmSetup` in `PledgeCardUpdateForm`,
 * then a refetch of the contract (the webhook attaches the card). The latch is
 * released on failure so a refusal is retryable, and held on success so one
 * pledge never gets two SetupIntents. The URL is exactly the Pages one (the
 * decline email, the notification and the renewal panel link to it).
 */
export function UpdateCard({ pledgeId }: { pledgeId: string }) {
  const { resolvedTheme } = useTheme();
  const { pledge, isLoading, refresh } = usePledgeDetail(pledgeId);
  const mounted = useMounted();
  const loading = !mounted || isLoading;

  const [preparedIntent, setPreparedIntent] = useState<PreparedPledgeIntent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [saved, setSaved] = useState(false);
  const hasRequestedRef = useRef(false);

  const canUpdateCard = pledgeActions(pledge).can_update_card;

  useEffect(() => {
    let cancelled = false;
    // Keyed on the pledge object, as the Pages effect: a re-read re-enters it, so a
    // released latch retries (a reload does too).
    if (!pledge || !canUpdateCard || hasRequestedRef.current) {
      return () => {
        cancelled = true;
      };
    }
    hasRequestedRef.current = true;
    const run = async () => {
      setIsPreparing(true);
      setLoadError(null);
      try {
        const result = await prepareCardUpdateAction(await fanAccessToken(), pledgeId);
        if (cancelled) return;
        if (result.success) setPreparedIntent(result.data);
        else {
          setLoadError(result.message || "We could not start that card update.");
          // F14: released on failure so the attempt is retryable; held on success.
          hasRequestedRef.current = false;
        }
      } catch {
        if (!cancelled) {
          setLoadError("We could not start that card update.");
          hasRequestedRef.current = false;
        }
      } finally {
        if (!cancelled) setIsPreparing(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [pledgeId, pledge, canUpdateCard]);

  const onSaved = () => {
    setSaved(true);
    // The webhook attaches the instrument, so the contract is re-read rather than patched.
    refresh();
  };

  const pageTitle = pledge
    ? `Update your card for ${pledge.guest_name} on ${pledge.podcast_name} | dLogos`
    : "Update your card | dLogos";
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  const reaffirmationOutstanding = Boolean(pledge?.reaffirmation_required_at);
  const closesBy = pledge ? formatPledgeExpiry(pledge.expires_at) : null;

  // Until the pledge is read: the screen's skeleton, fitted to it by the page's `fit` hole.
  if (loading) return <PledgeScreenSkeleton screen="update-card" />;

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
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">{PLEDGE_CARD_UPDATE_COPY.heading()}</h1>
        <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">{PLEDGE_CARD_UPDATE_COPY.blurb()}</p>
      </div>

      <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
        <CardHeader>
          <CardTitle className="text-lg font-semibold">{saved ? "Card saved" : "Card details"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!pledge && (
            <div
              className="rounded-2xl border border-dashed border-gray-300 p-6 text-sm text-muted-foreground dark:border-white/10"
              data-testid="update-card-not-found"
            >
              {PLEDGE_CARD_UPDATE_COPY.notFound()}
            </div>
          )}

          {pledge && (
            <>
              <div className="rounded-2xl border border-[#FFCC5F]/20 bg-gradient-to-br from-[#FFCC5F]/10 to-transparent p-4">
                <div className="text-base font-semibold text-gray-900 dark:text-white">
                  {pledge.guest_name} on {pledge.podcast_name}
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {pledge.recipient_organization_name ?? "No beneficiary was set for this nomination"}
                </div>
                <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Pledged</div>
                    <div className="mt-1 font-medium text-gray-900 dark:text-white">{formatCents(pledge.total_amount_cents)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Closes</div>
                    <div className="mt-1 font-medium text-gray-900 dark:text-white">
                      {closesBy ?? PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                    </div>
                  </div>
                </div>
              </div>

              {/* Not "all done" while a re-affirmation is outstanding: a new card does not clear it. */}
              {saved && (
                <div
                  className="rounded-2xl border border-emerald-500/20 bg-emerald-500/8 p-4 text-sm text-emerald-700 dark:text-emerald-300"
                  data-testid="update-card-saved"
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="space-y-2">
                      <div>{PLEDGE_CARD_UPDATE_COPY.saved()}</div>
                      {reaffirmationOutstanding && (
                        <div data-testid="update-card-still-needs-reaffirmation">
                          {PLEDGE_CARD_UPDATE_COPY.stillNeedsReaffirmation()}{" "}
                          <SiteLink href={`/pledges?pledge=${pledge.id}`} className="underline">
                            Open this pledge
                          </SiteLink>
                          .
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* The refusal is rendered, not hidden. */}
              {!saved && !canUpdateCard && (
                <div
                  className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-sm text-amber-700 dark:text-amber-300"
                  data-testid="update-card-not-replaceable"
                >
                  {PLEDGE_CARD_UPDATE_COPY.notReplaceable()}{" "}
                  <SiteLink href={`/pledges?pledge=${pledge.id}`} className="underline">
                    Open this pledge
                  </SiteLink>
                  .
                </div>
              )}

              {!saved && canUpdateCard && isPreparing && <PreparingCard />}

              {/* Where the paused-saving refusal lands: the route's own sentence. */}
              {!saved && canUpdateCard && loadError && (
                <div
                  className="rounded-2xl border border-rose-500/20 bg-rose-500/8 p-4 text-sm text-rose-700 dark:text-rose-300"
                  data-testid="update-card-error"
                >
                  {loadError}
                </div>
              )}

              {!saved && canUpdateCard && preparedIntent && <CardUpdatePayment preparedIntent={preparedIntent} theme={resolvedTheme} onSaved={onSaved} />}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
