import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useTheme } from "next-themes";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PledgeCardUpdateForm } from "@/components/pledges/PledgeCardUpdateForm";
import { pledgeActions } from "@/components/pledges/pledgeActions";
import { postPledgeWrite } from "@/components/pledges/authedFetch";
import { formatPledgeExpiry } from "@/components/pledges/pledgeWindow";
import { useUserPledgeDetail } from "@/hooks/usePledges";
import type { PreparedPledgeIntent } from "@/interfaces/pledge";
import {
  PLEDGE_CARD_UPDATE_COPY,
  PLEDGE_DASHBOARD_COPY,
} from "@/components/pledges/pledgeSurfaceCopy";
import { formatCents } from "@/lib/pledging/shared";

/**
 * THE DECLINE-RECOVERY SCREEN (P5-R10). `update-card`'s missing caller.
 *
 * `POST /api/v2/pledges/[id]/update-card` shipped in P4 with no client at all, while two fan-facing
 * documents and one in-app notification promised it. Two situations arrive here and the page must not
 * conflate them, because only one of them involves anything going wrong:
 *
 *  1. DECLINE RECOVERY. The conditional charge failed and there is a grace period to cure it.
 *  2. A CARD-BRAND CHANGE (R3). Stripe reported a new brand, which voids the cardholder agreement for
 *     merchant-initiated charges. Nothing failed; the pledge simply cannot be charged until it is
 *     re-affirmed.
 *
 * So the copy never says the card failed, and it never says saving a card finishes the job: a
 * replacement does NOT clear `reaffirmation_required_at`. The webhook says so in its own words — "THE
 * RE-AFFIRMATION FLAG IS NOT CLEARED HERE, WHATEVER THE REASON" — and the reaffirmation route is the
 * only thing that clears it. A fan who replaced a card and was told they were done would sit with an
 * uncharg[e]able pledge believing it was fixed, so the success state says what is still outstanding
 * and sends them back to the panel that does it.
 *
 * TWO DEFECTS OF `/pledges/[id]/complete` ARE DELIBERATELY NOT COPIED, because this page is its
 * sibling and the plan calls both out:
 *  - `loadStripe` is NOT called at module scope. There it fires a request to Stripe when the chunk
 *    loads, for every visitor including one who never reaches the form, and it evaluates a non-null
 *    assertion on an env var at import time.
 *  - The Elements appearance is NOT hardcoded to `theme: "night"`. Signed-out visitors are forced to
 *    light, so a dark-only card form is a black box on a cream page.
 *
 * NO `getLayout`, deliberately: the page needs `_app`'s `QueryClientProvider` for
 * `useUserPledgeDetail`, and a bare `getLayout` route gets no providers at all (g149).
 */

/** Lazily memoized, for the reason in the docblock. One promise per browser session. */
let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");
  }
  return stripePromise;
}

/**
 * F12. Through the ONE write helper, which owns the bearer, the token resolution and the envelope rule:
 * the envelope's `message` first and its stable `error` second. That order matters most on this page,
 * because `PLEDGE_SAVING_DISABLED_MESSAGE` is a real sentence explaining that saving is paused and
 * "pledge_saving_disabled" is not. The code stays on the Error for logs.
 */
async function postCardUpdate(pledgeId: string): Promise<PreparedPledgeIntent> {
  return postPledgeWrite<PreparedPledgeIntent>(`/api/v2/pledges/${pledgeId}/update-card`);
}

export default function UpdatePledgeCardPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const pledgeId = typeof router.query.id === "string" ? router.query.id : null;
  const { pledge, isLoading, mutate } = useUserPledgeDetail(pledgeId);

  const [preparedIntent, setPreparedIntent] = useState<PreparedPledgeIntent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [saved, setSaved] = useState(false);

  /**
   * A ref, not state, and the sibling page records why the hard way: as state this latch was a
   * dependency of the effect that set it, so the effect re-ran, its cleanup cancelled the request
   * already in flight, and both the `catch` and the `finally` were skipped — leaving the page on
   * "Preparing" forever with the reason swallowed.
   */
  const hasRequestedRef = useRef(false);

  const actions = pledgeActions(pledge);
  const canUpdateCard = actions.can_update_card;

  useEffect(() => {
    let cancelled = false;

    if (!pledgeId || !pledge || !canUpdateCard || hasRequestedRef.current) {
      return () => {
        cancelled = true;
      };
    }

    hasRequestedRef.current = true;
    setIsPreparing(true);
    setLoadError(null);

    postCardUpdate(pledgeId)
      .then((intent) => {
        if (!cancelled) setPreparedIntent(intent);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "We could not start that card update."
          );
          /*
           * F14. THE LATCH IS RELEASED ON FAILURE, so the attempt is retryable. Held, a fan who hit this
           * while saving was paused — which is every fan today — was stuck with the refusal for the life
           * of the mount: the effect would not re-enter even after the switch flipped or the network
           * recovered, and their only way out was a full reload.
           *
           * It stays held on SUCCESS, which is the case it exists for: a second prepare would mint a
           * second SetupIntent for one pledge.
           */
          hasRequestedRef.current = false;
        }
      })
      .finally(() => {
        if (!cancelled) setIsPreparing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pledgeId, pledge, canUpdateCard]);

  const onSaved = useCallback(async () => {
    setSaved(true);
    // The webhook attaches the instrument, so the contract is refetched rather than patched: this page
    // has no canonical row to write and guessing one would report a state the server has not reached.
    await mutate();
  }, [mutate]);

  const pageTitle = useMemo(() => {
    if (!pledge) return "Update your card | dLogos";
    return `Update your card for ${pledge.guest_name} on ${pledge.podcast_name} | dLogos`;
  }, [pledge]);

  const reaffirmationOutstanding = Boolean(pledge?.reaffirmation_required_at);
  const closesBy = pledge ? formatPledgeExpiry(pledge.expires_at) : null;

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        {/* A backer's own pledge, so there is nothing here for a crawler. */}
        <meta name="robots" content="noindex,nofollow" />
      </Head>

      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <Link
          href="/pledges"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" />
          Back to pledges
        </Link>

        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">
            {PLEDGE_CARD_UPDATE_COPY.heading()}
          </h1>
          <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            {PLEDGE_CARD_UPDATE_COPY.blurb()}
          </p>
        </div>

        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">
              {saved ? "Card saved" : "Card details"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading && <div className="text-sm text-muted-foreground">Loading pledge.</div>}

            {!isLoading && !pledge && (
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
                    {pledge.recipient_organization_name ??
                      "No beneficiary was set for this nomination"}
                  </div>
                  <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Pledged
                      </div>
                      <div className="mt-1 font-medium text-gray-900 dark:text-white">
                        {formatCents(pledge.total_amount_cents)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Closes
                      </div>
                      {/* P5-R7: the row's date, or a statement that there is not one. */}
                      <div className="mt-1 font-medium text-gray-900 dark:text-white">
                        {closesBy ?? PLEDGE_DASHBOARD_COPY.expiryNotAssigned()}
                      </div>
                    </div>
                  </div>
                </div>

                {/*
                  THE SUCCESS STATE IS NOT "ALL DONE" WHEN A RE-AFFIRMATION IS OUTSTANDING. A card
                  replacement does not clear `reaffirmation_required_at` — the webhook is explicit that
                  only the reaffirmation route does — so telling a fan they were finished would leave
                  them with a pledge that still cannot be charged and no idea why.
                */}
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
                            <Link href={`/pledges?pledge=${pledge.id}`} className="underline">
                              Open this pledge
                            </Link>
                            .
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/*
                  THE REFUSAL IS RENDERED, NOT HIDDEN. `can_update_card` is false for a pledge that has
                  been revoked, charged, refunded or has lapsed, and for one whose charge is already at
                  Stripe. A fan who followed a decline email past its cure deadline lands here, and a
                  blank page or a dead button would tell them nothing.
                */}
                {!saved && !canUpdateCard && (
                  <div
                    className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] p-4 text-sm text-amber-700 dark:text-amber-300"
                    data-testid="update-card-not-replaceable"
                  >
                    {PLEDGE_CARD_UPDATE_COPY.notReplaceable()}{" "}
                    <Link href={`/pledges?pledge=${pledge.id}`} className="underline">
                      Open this pledge
                    </Link>
                    .
                  </div>
                )}

                {!saved && canUpdateCard && isPreparing && (
                  <div className="rounded-2xl border border-gray-200/70 bg-gray-50 p-4 text-sm text-muted-foreground dark:border-white/10 dark:bg-white/[0.02]">
                    {PLEDGE_CARD_UPDATE_COPY.preparing()}
                  </div>
                )}

                {/*
                  Where the paused-saving refusal lands. `update-card` is gated on
                  `pledge_saving_enabled`, which is false, so this is the state a reviewer sees today:
                  the route's own sentence, rendered rather than swallowed.
                */}
                {!saved && canUpdateCard && loadError && (
                  <div
                    className="rounded-2xl border border-rose-500/20 bg-rose-500/8 p-4 text-sm text-rose-700 dark:text-rose-300"
                    data-testid="update-card-error"
                  >
                    {loadError}
                  </div>
                )}

                {!saved && canUpdateCard && preparedIntent && (
                  <Elements
                    stripe={getStripe()}
                    options={{
                      clientSecret: preparedIntent.client_secret,
                      appearance: {
                        // Follows the app's theme rather than pinning night. Signed-out visitors are
                        // forced to light, and a dark-only form is a black box on a cream page.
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
                    <PledgeCardUpdateForm onSaved={onSaved} />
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
