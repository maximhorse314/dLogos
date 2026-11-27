import { useState } from "react";
import Link from "next/link";
import { CreditCard, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  panelHasAction,
  resolveRenewalPanelState,
  type RenewalPanelState,
} from "@/components/pledges/renewalPanelState";
import type { PledgeContract } from "@/interfaces/pledge";
import { PLEDGE_CONSENT_CLAUSES, PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import { PLEDGE_REACTIVATION_WINDOW_DAYS } from "@/lib/pledging/renewal";
import { formatConsentDate } from "@/lib/pledging/shared";
import { formatPledgeExpiry } from "@/components/pledges/pledgeWindow";
import {
  PLEDGE_ACTION_LABELS,
  PLEDGE_RENEWAL_PANEL_COPY,
  explainRenewalPanelState,
} from "@/components/pledges/pledgeSurfaceCopy";
import { postPledgeWrite } from "@/components/pledges/authedFetch";

/**
 * THE CONFIRM SURFACE THE REMINDER EMAIL LINKS TO (§7 of the plan).
 *
 * The renewal reminder's action button points at `/pledges`, so a control has to be here or the
 * email is a promise pointing at nothing. This is the FUNCTIONAL FLOOR and P5 owns the designed
 * experience; what it has to get right is the part P5 cannot fix later, which is honesty about
 * state and the terms a fan is agreeing to.
 *
 * THE TWO OPERATIVE CLAUSES INLINE, THE REST BEHIND A LINK (P5-R11).
 *
 * This rendered all six clauses, which is the entire pledge agreement restated inside a dashboard
 * card. The dispute-evidence argument for inline terms is real -- a checkbox next to a link is
 * weaker evidence than a checkbox next to the text -- but it argues for the sentences that name the
 * OBLIGATION, and burying them under four more is how a fan comes to read none of them. So the
 * charge clause (what is charged, and by when) and the revocation clause (that they can get out)
 * stay on the page, verbatim from `PLEDGE_CONSENT_CLAUSES` rather than paraphrased, and `/terms`
 * carries agency, deductibility, renewal and identity. The server re-derives and hashes the real
 * preimage regardless -- the client has never decided what the terms say -- so what changed here is
 * what a fan reads, not what is stored or what they are bound by.
 *
 * THE DATE COMES FROM THE ROW, ALWAYS (S23). `PLEDGE_EXPIRY_WINDOW_DAYS` is a lie the moment a
 * pledge is renewed, and this is the component that renews, so a derived date here would be the
 * first place the lie appeared. The POST-renewal date is not shown at all: it is
 * `LEAST(now + 90 days, first affirmation + 180 days)` computed server-side at the instant of
 * confirming, so any date rendered before the click would be a guess.
 *
 * EVERY STATE ANSWERS, including the five with no action. A fan arriving from a reminder sent up to
 * 90 days ago is very likely to be in a state the email could not have known about, and a disabled
 * button with no sentence is the worst version of that.
 */

interface PledgeRenewalPanelProps {
  pledge: PledgeContract;
  /** Injected so the panel is testable at a fixed instant; the dashboard passes the real clock. */
  now?: string;
  /** Called after a successful write so the caller can revalidate its own list. */
  onDone?: () => void | Promise<void>;
}

type Action = "renew" | "reaffirm" | "reactivate";

/**
 * F6, round 2: the labels come from the POLICED table, not from a literal here. They were inline, so the
 * register net could not see them — the shortest, most-read strings on the surface were the only ones
 * outside it.
 */
const ACTION_LABEL: Record<Action, string> = {
  renew: PLEDGE_ACTION_LABELS.renew,
  reaffirm: PLEDGE_ACTION_LABELS.reaffirm,
  reactivate: PLEDGE_ACTION_LABELS.reactivate,
};

/**
 * F6. THE SENTENCES LIVE IN `pledgeSurfaceCopy`, NOT HERE. They used to be a local `explain()`, which
 * put nine fan-facing strings outside the one register net — no deductibility guard, no hype guard, no
 * filler-adverb guard. A sentence a component cannot export is a sentence no register test can police.
 *
 * EVERY DEADLINE GOES THROUGH `formatPledgeExpiry` (P5-R7), which returns null for an unassigned window,
 * and the copy module DROPS THE DATE CLAUSE rather than printing a placeholder inside it: a sentence
 * reading "stays open until a date we do not have" is worse than the same sentence without the clause.
 * The live states cannot arrive with a null (the resolver stands down for a live pledge with no window),
 * so those branches are defensive rather than reachable.
 */
function explain(state: RenewalPanelState): string {
  return explainRenewalPanelState(state, formatPledgeExpiry(stateExpiry(state)));
}

/** The date a state carries, or null for the two that carry none. */
function stateExpiry(state: RenewalPanelState): string | null {
  return "expiresAt" in state ? state.expiresAt : null;
}

function actionFor(state: RenewalPanelState): { action: Action; expiresAt: string } | null {
  if (state.kind === "can_renew" && state.expiresAt) {
    return { action: "renew", expiresAt: state.expiresAt };
  }
  if (state.kind === "needs_reaffirmation" && state.expiresAt) {
    return { action: "reaffirm", expiresAt: state.expiresAt };
  }
  if (state.kind === "window_closed" && state.canReactivate && state.expiresAt) {
    return { action: "reactivate", expiresAt: state.expiresAt };
  }
  return null;
}

export function PledgeRenewalPanel({ pledge, now, onDone }: PledgeRenewalPanelProps) {
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const state = resolveRenewalPanelState(
    pledge,
    now ?? new Date().toISOString(),
    PLEDGE_REACTIVATION_WINDOW_DAYS
  );

  if (state.kind === "not_applicable") return null;

  const offered = actionFor(state);
  const action = offered?.action ?? null;

  /**
   * The terms as the fan reads them. Composed from the same clause functions the hashed preimage
   * uses, so the page and the artifact cannot describe different obligations. The beneficiary
   * clause is omitted rather than rendered with a placeholder assignment id: a legacy v1 snapshot
   * genuinely has none, and an invented one inside a terms block reads as a fact.
   *
   * The deadline comes from `offered`, never from `pledge.expires_at` (P5-R7). Reading the pledge
   * directly is how a null column would reach `formatConsentDate` and print "Invalid Date" into a
   * terms list; reading the pair means there are no terms to render unless there is a date to name.
   */
  const terms: string[] = offered
    ? [
        PLEDGE_CONSENT_CLAUSES.charge(formatConsentDate(offered.expiresAt)),
        PLEDGE_CONSENT_CLAUSES.revocation(),
      ]
    : [];

  const submit = async () => {
    if (!action) return;
    setBusy(true);
    setFailure(null);

    try {
      /*
       * F12. ONE WRITE HELPER. This hand-rolled `fetch` and composed its own headers, and originally sent
       * NO `Authorization` at all — relying on a session cookie while every other pledge write sent a
       * bearer, so a backer on the custom-JWT path was refused here and nowhere else, with the refusal
       * reading as "this pledge cannot be renewed" rather than as an auth problem.
       *
       * `postPledgeWrite` resolves the token per call, which this surface needs: the panel can sit open
       * for a long time on a page a fan reached from a 90-day-old email, so a token captured at mount
       * may be stale by the time they press the button.
       *
       * THE ENVELOPE'S `message` IS WHAT A FAN READS, never `error`, and that rule now lives in the
       * helper rather than being restated here. Each route maps its refusal codes to a sentence naming
       * which of the states this panel could not have known about was actually true, so surfacing the
       * code would replace a real explanation with "reaffirmation_required".
       */
      await postPledgeWrite(`/api/v2/pledges/${pledge.id}/${action}`);

      setAgreed(false);
      await onDone?.();
    } catch (error) {
      /*
       * The helper THROWS the envelope's `message`, so a refusal and a network failure arrive the same
       * way and the refusal's own sentence has to be preferred. Falling back to the network wording for
       * a 409 would tell a fan the server was unreachable when it had just explained itself.
       */
      setFailure(
        error instanceof Error && error.message
          ? error.message
          : `We could not reach the server. Try again, and contact ${PLEDGE_CONTACT_EMAIL} if it keeps happening.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-pledge-renewal-panel={state.kind}
      className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.06] p-4 text-sm"
    >
      <div className="flex items-start gap-2 font-medium text-gray-900 dark:text-white">
        {state.kind === "needs_reaffirmation" || state.kind === "charge_failed" ? (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
        ) : (
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
        )}
        <span>{explain(state)}</span>
      </div>

      {/*
        DECLINE RECOVERY (P5-R8, P5-R10). Two destinations rather than a POST, because each needs a
        Stripe `<Elements>` mount of its own: replacing the card is a SetupIntent and completing the
        charge in-session is a PaymentIntent. Both are gated on the server's own flags, so a state
        that cannot be acted on renders its explanation and no control.
      */}
      {state.kind === "charge_failed" && (state.canUpdateCard || state.canRetry) && (
        <div className="mt-3 flex flex-wrap gap-2" data-testid="pledge-charge-failed-actions">
          {state.canUpdateCard && (
            <Button size="sm" asChild>
              <Link href={`/pledges/${pledge.id}/update-card`} data-pledge-action="update-card">
                <CreditCard className="mr-2 h-4 w-4" />
                {PLEDGE_ACTION_LABELS.updateCard}
              </Link>
            </Button>
          )}
          {state.canRetry && (
            <Button size="sm" variant="outline" asChild>
              <Link href={`/pledges/${pledge.id}/complete`} data-pledge-action="complete-charge">
                <RefreshCw className="mr-2 h-4 w-4" />
                {PLEDGE_ACTION_LABELS.completeCharge}
              </Link>
            </Button>
          )}
        </div>
      )}

      {panelHasAction(state) && action && (
        <>
          {/*
            The terms, on the page. See the file docblock for why they are not behind a link: a
            checkbox next to a link is weaker dispute evidence than a checkbox next to the text.
          */}
          <ul className="mt-3 space-y-1.5 text-xs text-gray-600 dark:text-gray-400">
            {terms.map((clause) => (
              <li key={clause}>{clause}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400" data-testid="pledge-terms-link">
            {PLEDGE_RENEWAL_PANEL_COPY.termsElsewhere()}{" "}
            <Link href="/terms" className="underline">
              {PLEDGE_RENEWAL_PANEL_COPY.termsLinkLabel()}
            </Link>
            .
          </p>

          <label className="mt-3 flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              disabled={busy}
            />
            <span>I have read these terms and I confirm them.</span>
          </label>

          <Button
            className="mt-3"
            data-pledge-action={action}
            onClick={() => void submit()}
            disabled={!agreed || busy}
          >
            {busy ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            {ACTION_LABEL[action]}
          </Button>
        </>
      )}

      {failure && (
        <p className="mt-3 text-xs text-rose-600 dark:text-rose-300" role="alert">
          {failure}
        </p>
      )}
    </div>
  );
}
