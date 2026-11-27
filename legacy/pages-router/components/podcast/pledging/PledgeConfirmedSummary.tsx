import { AlertTriangle, Check, Clock, Info, Plus } from "lucide-react";
import type {
  ConditionalPledgeStatus,
  PledgeContract,
  PledgeStatus,
} from "@/interfaces/pledge";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { formatCents } from "@/lib/pledging/shared";
import { formatPledgeExpiry } from "@/components/pledges/pledgeWindow";
import {
  PLEDGE_OUTCOME_COPY,
  resolvePledgeOutcome,
  type PledgeOutcome,
} from "@/components/pledges/pledgeOutcome";
import type { PledgeResult } from "@/components/podcast/v3/universal-share/types";

/**
 * One paint per tone, so a state cannot be given a colour that contradicts its sentence. Green is
 * reachable only from the `positive` tone, which `pledgeOutcome` grants to three states.
 */
const SUMMARY_TONE: Record<
  PledgeOutcome["tone"],
  { panel: string; badge: string; eyebrow: string; Icon: typeof Check }
> = {
  positive: {
    panel: "border-emerald-400/20 from-emerald-500/[0.08] to-emerald-400/[0.02]",
    badge: "border-emerald-400/60 text-emerald-300",
    eyebrow: "text-emerald-400/80",
    Icon: Check,
  },
  pending: {
    panel: "border-violet-400/20 from-violet-500/[0.08] to-violet-400/[0.02]",
    badge: "border-violet-400/60 text-violet-300",
    eyebrow: "text-violet-300/80",
    Icon: Clock,
  },
  attention: {
    panel: "border-amber-400/20 from-amber-500/[0.08] to-amber-400/[0.02]",
    badge: "border-amber-400/60 text-amber-300",
    eyebrow: "text-amber-300/80",
    Icon: AlertTriangle,
  },
  settled: {
    panel: "border-white/10 from-white/[0.05] to-white/[0.01]",
    badge: "border-white/25 text-white/60",
    eyebrow: "text-white/50",
    Icon: Info,
  },
};

/**
 * Normalize a `PledgeContract` (full API shape) into the lighter `PledgeResult`
 * view-model used by the share / nominate flows.
 */
export function toPledgeResult(pledge: PledgeContract): PledgeResult {
  return {
    amount_cents: pledge.total_amount_cents,
    pledge_id: pledge.id,
    organization_name: pledge.recipient_organization_name ?? undefined,
    split_now_percent: pledge.split_now_percent,
    split_later_percent: pledge.split_later_percent,
    send_now_amount_cents: pledge.send_now_amount_cents,
    send_later_amount_cents: pledge.send_later_amount_cents,
    /**
     * THE EMPTY STRING IS THE ABSENT MARKER, and it is a compromise with a reason (P5-R7).
     *
     * `PledgeContract.expires_at` is `string | null` now, while `PledgeResult.expires_at` is
     * `string` and lives in `components/podcast/v3/universal-share/types.ts`, which this phase
     * does not own. So the null has to become something, and every other candidate is worse: a
     * synthesized date is the leak this ruling exists to remove, and `created_at` would name a day
     * the fan never agreed to.
     *
     * `""` is safe because it is falsy: `formatPledgeExpiry` returns null for it, so the component
     * below states that no closing date is recorded instead of printing "Invalid Date". Pinned by
     * a test. Widening `PledgeResult` is owed work, recorded in `docs/tech-debt.md`.
     */
    expires_at: pledge.expires_at ?? "",
  };
}

interface PledgeConfirmedSummaryProps {
  pledgeResult: PledgeResult;
  onPledgeMore: () => void;
  /** Optional outer padding class — lets compact/modal vs. full-page callers
   *  control their own spacing. */
  className?: string;
  /**
   * THE STATE PAIR, WHICH `PledgeResult` DOES NOT CARRY (P5, Track C item 5).
   *
   * This is the A→C seam: `commitPledge`'s `confirmed` outcome returns `status` and
   * `conditionalStatus`, and a contract carries both, so either caller can hand over what actually
   * happened. Optional, and its absence means "assume it is live", which is the behaviour every
   * existing caller had — so Track B's mounts keep compiling and keep rendering what they rendered.
   */
  outcome?: {
    status: PledgeStatus;
    conditionalStatus: ConditionalPledgeStatus;
    reaffirmationRequiredAt?: string | null;
  };
}

/**
 * Read-only summary of a pledge, rendered when the fan revisits the pledge step after already backing
 * the conversation. Shows the amount, the beneficiary, and when the conditional charge expires, plus a
 * "Pledge more" CTA. The now/later percentage row went with the conditional-only collapse: one shape
 * needs no split, and both amounts are already stated in dollars.
 *
 * IT USED TO RENDER ONE EMERALD "PLEDGE CONFIRMED" PANEL FOR EVERY STATE. `PledgeResult` carries only
 * amounts, ids, splits and an expiry, so the panel said "confirmed" over a pledge that was failed,
 * revoked, expired, refunded, charging or waiting on a re-affirmation. Passing the state pair resolves
 * it through `pledgeOutcome`, which reserves green for the three states where green is honest.
 */
export function PledgeConfirmedSummary({
  pledgeResult,
  onPledgeMore,
  className,
  outcome,
}: PledgeConfirmedSummaryProps) {
  const hasLater = pledgeResult.send_later_amount_cents > 0;
  /**
   * Every new pledge is conditional, so this is always zero and the row would
   * claim a charge that never happened. Kept behind a guard rather than deleted
   * because a pledge made before the conditional-only change really did capture
   * a portion up front, and this summary still renders those.
   */
  const hasCharged = pledgeResult.send_now_amount_cents > 0;
  const expiresAtLabel = formatPledgeExpiry(pledgeResult.expires_at);

  /**
   * Absent `outcome`, the pledge is assumed live, which is what every caller rendered before. That
   * assumption is now written down in one place instead of being baked into the panel's colours.
   */
  const resolved = resolvePledgeOutcome(
    outcome
      ? {
          status: outcome.status,
          conditionalStatus: outcome.conditionalStatus,
          reaffirmationRequiredAt: outcome.reaffirmationRequiredAt,
        }
      : { status: "confirmed", conditionalStatus: "active" }
  );
  const copy = PLEDGE_OUTCOME_COPY[resolved.kind];
  const tone = SUMMARY_TONE[resolved.tone];

  return (
    <div className={className} data-pledge-outcome={resolved.kind}>
      <div className={`rounded-2xl border bg-gradient-to-br p-5 ${tone.panel}`}>
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${tone.badge}`}
          >
            <tone.Icon className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div className="flex-1">
            <div
              className={`text-[10px] font-bold uppercase tracking-[0.12em] ${tone.eyebrow}`}
              data-testid="summary-headline"
            >
              {copy.headline}
            </div>
            <div className="mt-0.5 text-2xl font-black text-white">
              {formatCents(pledgeResult.amount_cents)}
            </div>
          </div>
        </div>

        {/*
          The state's own sentence. It is what replaces a green tick standing in for an explanation,
          and it always says what happened to the money (pinned in `pledgeOutcome`'s suite).
        */}
        <p className="mt-3 text-xs leading-relaxed text-white/60" data-testid="summary-detail">
          {copy.detail}
        </p>

        <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-4 text-xs">
          {hasCharged && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/40">Sent today</span>
              <span className="font-semibold text-white/80">
                {formatCents(pledgeResult.send_now_amount_cents)}
                <span className="ml-2 text-[10px] font-medium text-emerald-400/80">✓ charged</span>
              </span>
            </div>
          )}
          {hasLater && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/40">Charged if published</span>
              <span className="text-right font-semibold text-white/80">
                {formatCents(pledgeResult.send_later_amount_cents)}
                {/*
                  P5-R7. The deadline clause appears only when the row carries a deadline. It used
                  to run `formatConsentDate` unconditionally, which was safe only because the mapper
                  was inventing a date for every row that lacked one.
                */}
                {expiresAtLabel && (
                  <span className="ml-2 text-[10px] font-medium text-white/45">
                    by {expiresAtLabel}
                  </span>
                )}
              </span>
            </div>
          )}
          {hasLater && !expiresAtLabel && (
            <div className="text-[11px] text-white/45" data-testid="summary-window-unassigned">
              No closing date is recorded for this pledge yet.
            </div>
          )}
          {pledgeResult.organization_name && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-white/40">Beneficiary</span>
              <span className="text-right font-semibold text-white/80">
                {pledgeResult.organization_name}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <ButtonAtom variant="primary" onClick={onPledgeMore} className="w-full">
          <span className="inline-flex items-center gap-1.5">
            <Plus className="h-4 w-4" />
            Pledge more
          </span>
        </ButtonAtom>
      </div>
    </div>
  );
}
