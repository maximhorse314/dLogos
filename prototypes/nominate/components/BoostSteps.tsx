import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Zap } from "lucide-react";
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
/*
 * THE BOOST BUTTON'S COLOUR, from the one module that owns it (see PledgeSteps
 * for the same import and its reason): colour is shared across surfaces, shape
 * is this flow's own.
 */
import { BACKING_FILL_BOOST } from "@/components/nomination/backingButtonFill";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { PairChip } from "./PairChip";
import type { Show, Speaker } from "./data";
import {
  formatPledgeMoney,
  nextRadioIndex,
  parsePledgeAmountInput,
  pledgeIdentityState,
  type PledgeIdentityFields,
} from "./pledgeLogic";
import { PledgeIdentityBlock, PledgeNotice } from "./PledgeSteps";
import {
  BOOST_TAKEOVER_COPY as COPY,
  BOOST_TAKEOVER_LINES as LINES,
  boostAmountPresets,
  boostAmountState,
  boostBoardLine,
} from "./boostLogic";

/**
 * The boost takeover's two money steps.
 *
 * `PledgeSteps`' blue twin: same anatomy (pair chip, card, radiogroup of
 * amounts, custom field, identity block, public toggle, one forward control),
 * minus everything a boost does not have — no beneficiary, no fee receipt, no
 * cadence, no consent panel, no OTP screen. The pay step is Stripe's own
 * embedded Checkout rather than a PaymentElement, because a boost is a
 * customer-initiated charge today and Checkout already collects the email,
 * takes the card and issues the receipt.
 */

let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");
  }
  return stripePromise;
}

/* ── Step: the boost ──────────────────────────────────────────────── */

export interface BoostAmountStepProps {
  speaker: Speaker;
  show: Show;
  amountCents: number | null;
  onAmount: (cents: number | null) => void;
  isPublic: boolean;
  onIsPublic: (next: boolean) => void;
  /** Real aggregates, or null while unknown. Never a zero standing in for unknown. */
  stats?: { totalAmountCents: number; boostCount: number } | null;
  /** The identity fields, when the flow holds no session at all. */
  identity?: { fields: PledgeIdentityFields; onFields: (next: PledgeIdentityFields) => void } | null;
  /** Who the flow already knows this fan to be, when `identity` is absent. */
  signedInAs?: { name: string; email: string } | null;
  /** True when continuing will also create this fan's vote. */
  castsVote?: boolean;
  /** True once the vote is written, which freezes the public-name choice. */
  publicChoiceLocked?: boolean;
  /** The vote write is in flight. */
  committing?: boolean;
  /** A refusal from the vote write. */
  commitError?: string | null;
  onContinue: () => void;
  onExit: () => void;
}

export function BoostAmountStep({
  speaker,
  show,
  amountCents,
  onAmount,
  isPublic,
  onIsPublic,
  stats,
  identity,
  signedInAs,
  castsVote = false,
  publicChoiceLocked = false,
  committing = false,
  commitError,
  onContinue,
  onExit,
}: BoostAmountStepProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const presets = useMemo(() => boostAmountPresets(), []);
  const amount = boostAmountState(amountCents);
  const boardLine = boostBoardLine(stats ?? null);

  const customIndex = presets.length;
  const optionCount = presets.length + 1;
  const optionRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedIndex = customOpen ? customIndex : presets.findIndex((c) => c === amountCents);
  const rovingIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const selectOption = (index: number) => {
    if (index === customIndex) {
      setCustomOpen(true);
      setCustomValue("");
      onAmount(null);
    } else {
      setCustomOpen(false);
      onAmount(presets[index]);
    }
    optionRefs.current[index]?.focus();
  };

  const identityOk = !identity || pledgeIdentityState(identity.fields).valid;
  const canContinue = amount.valid && identityOk && !committing;
  const blockedReason = committing
    ? null
    : !amount.valid && amount.reason === "empty"
      ? COPY.amountEmpty
      : !identityOk
        ? COPY.identityIncomplete
        : null;

  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCardPledge} data-testid="boost-amount-step">
        <h2 className={s.stepTitlePledge}>{COPY.amountTitle}</h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>{COPY.amountLead}</p>
        {/* The board, ONLY once the read has answered — the unknown state says nothing. */}
        {boardLine ? (
          <p className={s.boostBoardLine} data-testid="boost-board-line">
            {boardLine}
          </p>
        ) : null}

        <div
          className={s.pledgeTiles}
          role="radiogroup"
          aria-label="Boost amount"
          onKeyDown={(event) => {
            const next = nextRadioIndex(event.key, selectedIndex, optionCount);
            if (next === null) return;
            event.preventDefault();
            selectOption(next);
          }}
        >
          {presets.map((cents, index) => {
            const selected = !customOpen && amountCents === cents;
            return (
              <button
                key={cents}
                type="button"
                role="radio"
                aria-checked={selected}
                tabIndex={index === rovingIndex ? 0 : -1}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                className={selected ? `${s.pledgeTile} ${s.boostTileOn}` : s.pledgeTile}
                onClick={() => selectOption(index)}
              >
                {formatPledgeMoney(cents)}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={customOpen}
            tabIndex={customIndex === rovingIndex ? 0 : -1}
            ref={(node) => {
              optionRefs.current[customIndex] = node;
            }}
            className={customOpen ? `${s.pledgeCustomBtn} ${s.boostTileOn}` : s.pledgeCustomBtn}
            onClick={() => selectOption(customIndex)}
          >
            {COPY.amountCustomLabel}
          </button>
        </div>

        {customOpen ? (
          <label className={s.pledgeCustomField}>
            <span className={s.pledgeCustomPrefix} aria-hidden="true">
              $
            </span>
            <span className={s.pledgeLive}>{COPY.amountCustomFieldLabel}</span>
            <input
              className={s.pledgeCustomInput}
              inputMode="decimal"
              autoFocus
              data-testid="boost-custom-amount"
              value={customValue}
              onChange={(event) => {
                setCustomValue(event.target.value);
                onAmount(parsePledgeAmountInput(event.target.value));
              }}
            />
          </label>
        ) : null}

        {amount.reason === "below-min" || amount.reason === "above-max" || amount.reason === "not-whole" ? (
          <p className={s.pledgeAmountNote} role="status">
            {COPY.amountBoundsLabel}
          </p>
        ) : null}

        {/*
         * What the money does, in one line each: the reach estimate (the shared
         * model the boost card has always used) and the charged-today fact. A
         * boost has no receipt to itemise — there is no fee and no split.
         */}
        {amount.valid ? (
          <p className={s.boostReach} data-testid="boost-reach">
            <Zap size={15} aria-hidden="true" fill="currentColor" />
            {LINES.reach(amount.reachPeople.toLocaleString("en-US"))}
          </p>
        ) : null}
        <p className={s.pledgeNote}>{COPY.chargedToday}</p>

        {identity ? (
          <PledgeIdentityBlock
            {...identity}
            heading={COPY.identityHeading}
            emailNote={COPY.identityEmailNote}
          />
        ) : signedInAs ? (
          <p className={s.pledgeIdentityKnown} data-testid="boost-identity-known">
            {LINES.boostingAs(signedInAs.name, signedInAs.email)}
          </p>
        ) : null}

        <label className={s.pledgeToggle}>
          <input
            type="checkbox"
            className={s.pledgeToggleBox}
            checked={isPublic}
            disabled={publicChoiceLocked}
            data-testid="boost-public-toggle"
            onChange={(event) => onIsPublic(event.target.checked)}
          />
          <span>
            <span className={s.pledgeToggleLabel}>{COPY.publicToggleLabel}</span>
            {publicChoiceLocked ? (
              <span className={s.pledgeToggleNote} style={{ display: "block" }} data-testid="boost-public-locked">
                {COPY.publicToggleLockedNote}
              </span>
            ) : castsVote ? (
              <span className={s.pledgeToggleNote} style={{ display: "block" }}>
                {COPY.publicToggleVoteNote}
              </span>
            ) : null}
          </span>
        </label>

        {commitError ? (
          <PledgeNotice body={commitError} tone="error" testId="boost-vote-error" />
        ) : null}

        <div className={s.stepActions}>
          <button type="button" className={s.btnQuiet} onClick={onExit} disabled={committing}>
            {COPY.exitWithoutBoosting}
          </button>
          <div className={s.stepActionsEnd}>
            {/* Sky, because this is the boost button: one act, one colour, every surface. */}
            <button
              type="button"
              className={`${s.btnBoost} ${BACKING_FILL_BOOST}`}
              onClick={onContinue}
              disabled={!canContinue}
              data-testid="boost-continue"
            >
              {committing ? COPY.votingBusy : COPY.amountContinue}
              {committing ? null : <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>
        {blockedReason ? <p className={s.pledgeSubNote}>{blockedReason}</p> : null}
      </div>
    </div>
  );
}

/* ── Step: pay ────────────────────────────────────────────────────── */

export interface BoostPayStepProps {
  speaker: Speaker;
  show: Show;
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
  onRally: () => void;
  /** Rendered beneath the frame; the flow supplies its own notice slot if any. */
  footer?: ReactNode;
}

export function BoostPayStep({
  speaker,
  show,
  amountCents,
  checkoutOptions,
  status,
  error,
  onRetry,
  onBack,
  onRally,
  footer,
}: BoostPayStepProps) {
  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCardPledge} data-testid="boost-pay-step">
        <h2 className={s.stepTitlePledge}>{COPY.payTitle}</h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>
          {LINES.payLead(formatPledgeMoney(amountCents))}
        </p>

        {status === "confirming" ? (
          <PledgeNotice
            title={COPY.confirmingTitle}
            body={COPY.confirmingBody}
            testId="boost-confirming"
            action={
              <button type="button" className={s.btnSecondary} onClick={onRally}>
                {COPY.confirmingAction}
              </button>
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
                <button type="button" className={s.btnQuiet} onClick={onRally}>
                  {COPY.payRefusedAction}
                </button>
              </>
            }
          />
        ) : checkoutOptions ? (
          <div className={s.boostPayFrame} data-testid="boost-checkout-frame">
            {status === "preparing" ? (
              <p className={s.pledgeNote} role="status">
                {COPY.payPreparing}
              </p>
            ) : null}
            <EmbeddedCheckoutProvider stripe={getStripe()} options={checkoutOptions}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          </div>
        ) : null}

        <p className={s.pledgeTermsText}>{COPY.payProcessor}</p>
        {footer}

        {status !== "confirming" && status !== "confirmed" ? (
          <div className={s.stepActions}>
            <button type="button" className={s.btnGhost} onClick={onBack}>
              {COPY.payBack}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
