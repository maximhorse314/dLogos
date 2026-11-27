"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, ChevronsUpDown, HandHeart, LoaderCircle } from "lucide-react";
import { OtpInput } from "@/components/ui/otp-input";
import { stripMarkdown } from "@/utils/stripMarkdown";
/*
 * THE PLEDGE BUTTON'S COLOUR, from the one module that owns it.
 *
 * `backingButtonFill` is the single source for "gold is pledge, blue is boost" across the
 * nomination page's backing row, the boost card and the pledge card, and its own docblock
 * says it supplies COLOUR ONLY while geometry belongs to the surface. So this flow takes
 * the fill and keeps its own shape (`s.btnPledge`), which is exactly the split that module
 * asks for — and a fan who learned the pair on the nomination page meets the same gold
 * here rather than a violet primary that looks like every other Continue.
 */
import { BACKING_FILL_PLEDGE } from "@/lib/nomination/backingButtonFill";
import { PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import { beneficiaryOptions, type NominationBeneficiaryOption, type NominationBeneficiaryState } from "../../_lib/beneficiary";
import { beneficiaryChosenByLabel } from "@/lib/nomination/nominationPledgeCopy";
import { upsizeEveryOrgLogoUrl } from "@/lib/pledging/organizationLogo";
import { renderableImage } from "@/lib/images/renderable";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "../nominate.module.css";
import { pendingProps } from "../pulses";
import { PledgeTitle } from "./PledgeTitle";
import { onExitClick } from "./flowExit";
import { FeeTooltip, NameChoiceTooltip, PledgeProgress } from "./pledgeLazy";
import { BeneficiaryPulse, ExitPulse, HowPledgingWorks, InfoIconPulse, PENDING_TITLE_PAIRS, PledgingAsPulse, ReceiptPulse, SignedInPayPulse } from "./PledgePending";
import { usePublishedHeight } from "@/app/_shared/islands/usePublishedHeight";
import type { Show, Speaker } from "@/lib/nominate/data";
import { initialsOf } from "@/lib/nominate/logic";
import {
  PLEDGE_SUGGESTED_CENTS,
  PLEDGE_TAKEOVER_COPY as COPY,
  PLEDGE_TAKEOVER_LINES as LINES,
  formatPledgeMoney,
  nextRadioIndex,
  parsePledgeAmountInput,
  pledgeAmountPresets,
  pledgeAmountState,
  pledgeChargeSentence,
  pledgeIdentityState,
  pledgeTitlePairs,
  type PledgeIdentityFields,
  type PledgeIdentityIssue,
  type PledgeProgressLine,
} from "@/lib/nominate/pledgeLogic";

/**
 * The pledge takeover's money step, one screen since 2026-10-07 (D6).
 *
 * The surface is a rewrite; the MECHANISMS are `PhaseOnePledgeFlow`'s and are
 * carried deliberately, each with the reason it cannot change (dossier §1.3):
 * the beneficiary is read and never chosen, its logo is null rather than podcast
 * artwork, `set_by_role` is the only thing that licenses "chosen by the show",
 * the fee is a computed figure and never a rate, the expiry comes from the
 * server's row or is not named, and the consent text that gets recorded is the
 * server's own string. Before the press the fan reads the same clauses through
 * `pledgeTermsPreview`, with the window in place of the date.
 *
 * What is new is the register (this file's own stylesheet, so the two staged
 * flows cannot drift) and the accessibility posture: the amount presets are a
 * real radiogroup rather than colour-only selection, and every refusal is a
 * sentence rather than a disabled button.
 */

/**
 * The organization's logo as `next/image` takes it (every.org's, upsized), or null: initials,
 * never another entity's picture (`renderableImage` drops the generic placeholders).
 */
function organizationLogoUrl(imageUrl: string | null | undefined): string | null {
  return renderableImage(upsizeEveryOrgLogoUrl(imageUrl), "show");
}

/* ── The beneficiary, read-only (D4) ──────────────────────────────── */

/**
 * Who chose this cause. An admin's choice must never be described as the host's: the role is
 * the only thing that licenses the second wording, and both PhaseOnePledgeFlow suites pin it.
 */
function chosenByLabel(beneficiary: NominationBeneficiaryOption): string {
  return beneficiaryChosenByLabel(beneficiary.chosen_by ?? (beneficiary.set_by_role === "podcaster" ? "show" : "dlogos"));
}

/**
 * THE CAUSE SELECTOR, for a nomination with two or three causes: the card's own name line, as a
 * native select, so the card keeps the single-cause height (the frame's pulse) and nothing moves
 * when the causes arrive. Native for its semantics: one Tab stop, the arrow keys, the platform's
 * list on a phone, and a name a screen reader reads with the position ("2 of 3"). The options are
 * grouped by who chose each cause, which the closed control has no room to say. The pick goes
 * to the flow (`usePledgeCommit.pickBeneficiary`), which sends it as before.
 */
function CauseSelect({
  causes,
  value,
  onPick,
}: {
  causes: NominationBeneficiaryOption[];
  value: string;
  onPick: (organizationId: string) => void;
}) {
  const groups: Array<{ label: string; causes: NominationBeneficiaryOption[] }> = [];
  for (const cause of causes) {
    const label = chosenByLabel(cause);
    const group = groups.find((g) => g.label === label);
    if (group) group.causes.push(cause);
    else groups.push({ label, causes: [cause] });
  }
  const current = causes.find((cause) => cause.organization.id === value);
  return (
    <span className={s.pledgeBenPick}>
      <select
        className={`${s.pledgeBenName} ${s.pledgeBenSelect}`}
        aria-label={COPY.beneficiaryPickLabel}
        title={current?.organization.name}
        value={value}
        onChange={(event) => onPick(event.target.value)}
        data-testid="pledge-beneficiary-select"
      >
        {groups.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.causes.map((cause) => (
              <option key={cause.organization.id} value={cause.organization.id}>
                {cause.organization.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <ChevronsUpDown size={16} aria-hidden="true" className={s.pledgeBenSelectIcon} />
    </span>
  );
}

export function PledgeBeneficiaryCard({
  beneficiary,
  earmarkCents,
  causes,
  onPick,
}: {
  beneficiary: NominationBeneficiaryOption;
  /** Named only once there is a valid amount; a $0 earmark is not a fact. */
  earmarkCents?: number;
  /** Every cause on the nomination; with two or more and `onPick`, the name is the cause selector. */
  causes?: NominationBeneficiaryOption[];
  onPick?: (organizationId: string) => void;
}) {
  const organization = beneficiary.organization;
  const logo = organizationLogoUrl(organization.image_url);
  /* Collapsed by default (2026-10-07 round, item 6): who and how much up front, the rest
     one tap away so the card stops crowding the amount above it. */
  const [open, setOpen] = useState(false);
  const detailsId = `pledge-ben-${organization.id}`;

  return (
    <div className={s.pledgeBeneficiary} data-testid="pledge-beneficiary">
      <span className={s.pledgeBenRing}>
        <span className={s.pledgeBenInner}>
          {/* The initials under the photo: a logo that fails to load is hidden (`ImageFallbacks`). */}
          <span aria-hidden="true" style={{ gridArea: "1 / 1" }}>
            {initialsOf(organization.name)}
          </span>
          {logo ? (
            <AvatarPhoto src={logo} alt={`${organization.name} logo`} width={48} height={48} sizes="48px" className={s.pledgeBenLogo} style={{ gridArea: "1 / 1" }} />
          ) : null}
        </span>
      </span>
      <div className={s.pledgeBenBody}>
        <div className={s.pledgeBenHead}>
          {onPick && causes && causes.length > 1 ? (
            <CauseSelect causes={causes} value={organization.id} onPick={onPick} />
          ) : (
            <p className={s.pledgeBenName}>{organization.name}</p>
          )}
          <button
            type="button"
            className={s.pledgeBenCaret}
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={LINES.beneficiaryMore(organization.name)}
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronDown size={18} aria-hidden="true" className={open ? s.pledgeBenCaretOpen : undefined} />
          </button>
        </div>
        {/* Named only once there is a valid amount: a $0 earmark is not a fact. */}
        {earmarkCents !== undefined && earmarkCents > 0 ? (
          <p className={s.pledgeBenRelease}>
            {LINES.releasedTo(formatPledgeMoney(earmarkCents), organization.name)}
          </p>
        ) : null}
        {open ? (
        <div id={detailsId} className={s.pledgeBenDetails}>
        <div className={s.pledgeBenEyebrow}>
          {COPY.beneficiaryLabel}
          <span className={s.pledgeBenRole}>{chosenByLabel(beneficiary)}</span>
        </div>
        {/*
         * THE MISSION, and only the mission: every.org's own account of what the
         * organization does, mirrored into `verified_organizations` at import.
         *
         * The assignment line that used to sit under it ("This organization is the
         * named recipient for this nomination.") is GONE. The green release line
         * below already names who receives what for this nomination, so the sentence
         * restated the card's own subject one line above the figure that proves it.
         * The mechanism fact it carried is unchanged where it is load-bearing: the
         * consent artifact still records the named recipient, its EIN and the
         * beneficiary assignment id (`lib/pledging/copy.ts`).
         */}
        {/* Stored descriptions can carry markdown (some were written by an LLM research prompt). */}
        {stripMarkdown(organization.display_description) ? (
          <p className={s.pledgeBenLine}>{stripMarkdown(organization.display_description)}</p>
        ) : null}
        <div className={s.pledgeBenMeta}>
          {organization.ein ? (
            <span>
              {COPY.beneficiaryEin} {organization.ein}
            </span>
          ) : null}
          {organization.website_url ? (
            <a href={organization.website_url} target="_blank" rel="noopener noreferrer">
              {COPY.beneficiaryWebsite}
            </a>
          ) : null}
        </div>
        </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The beneficiary's non-ready states, kept apart for the reason the hook keeps
 * them apart: "unconfigured" is a claim about the nomination and "unreachable" is
 * a claim about us, and telling a fan on a dropped connection that someone's
 * campaign is closed to pledges is a false statement about a third party.
 *
 * Each fills the place the frame reserved for the cause's card and the receipt
 * (`.pledgeBenSlot`, held at that height by a hidden copy of their pulses), so a
 * nomination with no cause keeps the card's height. "unconfigured" is the designed
 * empty state: the cause's place, empty, saying why no pledge can be made here and
 * what still can be done.
 */
function BeneficiaryFallback({ state, retrying = false }: { state: NominationBeneficiaryState; retrying?: boolean }) {
  if (state.status === "loading") {
    return (
      <div className={s.pledgeBenEmpty} role="status" data-testid="beneficiary-loading">
        <p className={s.pledgeBenEmptyText}>{COPY.beneficiaryLoading}</p>
      </div>
    );
  }
  if (state.status === "unconfigured") {
    return (
      <div className={s.pledgeBenEmpty} data-testid="beneficiary-unavailable">
        <span className={s.pledgeBenEmptyMark} aria-hidden="true">
          <HandHeart size={20} />
        </span>
        <p className={s.pledgeBenEmptyTitle}>{COPY.beneficiaryNoneTitle}</p>
        <p className={s.pledgeBenEmptyText}>
          {state.message} {COPY.beneficiaryNoneReason}
        </p>
        <p className={s.pledgeBenEmptyNote}>{COPY.beneficiaryUnaffected}</p>
      </div>
    );
  }
  if (state.status === "unreachable") {
    return (
      <div className={s.pledgeBenEmpty} data-testid="beneficiary-unreachable">
        <p className={s.pledgeBenEmptyText}>{state.message}</p>
        <button type="button" className={s.btnQuiet} onClick={state.retry} disabled={retrying} aria-busy={retrying || undefined}>
          {retrying ? COPY.beneficiaryLoading : COPY.beneficiaryRetry}
        </button>
      </div>
    );
  }
  return null;
}

/**
 * A refusal, stated. Every path that stops a pledge renders one of these rather
 * than a dead control: a disabled button with no sentence is the defect this
 * phase's envelope discipline exists to prevent, and with saving switched off it
 * is the state a reviewer will actually see.
 */
export function PledgeNotice({
  title,
  body,
  tone = "plain",
  action,
  testId,
}: {
  /**
   * Optional, and deliberately absent for a refusal. A FIXED title over a
   * server-supplied body is how a screen ends up reading "Pledging is paused." above
   * a sentence about the vote gate, or about pledging being closed for this
   * nomination: the same branch renders every refusal the route can return. The
   * server's own sentence leads instead.
   */
  title?: string;
  body: string;
  tone?: "plain" | "warn" | "error";
  action?: ReactNode;
  testId?: string;
}) {
  const toneClass =
    tone === "warn" ? ` ${s.pledgeNoticeWarn}` : tone === "error" ? ` ${s.pledgeNoticeError}` : "";
  return (
    <div
      className={`${s.pledgeNotice}${toneClass}`}
      /*
       * An error INTERRUPTS: it is the answer to something the fan just did, and a
       * polite region would queue it behind whatever else is being announced.
       * Everything else here is a status.
       */
      role={tone === "error" ? "alert" : "status"}
      data-testid={testId}
    >
      {title ? <p className={s.pledgeNoticeTitle}>{title}</p> : null}
      <p style={{ margin: 0 }}>{body}</p>
      {action ? <div className={s.pledgeNoticeAction}>{action}</div> : null}
    </div>
  );
}

/* ── Who is pledging (AR-1) ───────────────────────────────────────── */

const IDENTITY_ISSUE_COPY: Record<PledgeIdentityIssue, string> = {
  "first-name": COPY.identityFirstNameError,
  "last-name": COPY.identityLastNameError,
  "email-missing": COPY.identityEmailMissingError,
  "email-format": COPY.identityEmailFormatError,
  "email-length": COPY.identityEmailLengthError,
};

export interface PledgeIdentityProps {
  fields: PledgeIdentityFields;
  onFields: (next: PledgeIdentityFields) => void;
}

/** The outstanding code, as the flow holds it. Absent until a code is sent. */
export interface PledgeVerificationProps {
  email: string;
  isLoading: boolean;
  error: string | null;
  onComplete: (code: string) => void;
  onBack: () => void;
}

/**
 * Inline verification (2026-10-07, B3): "Send code" beside the email, then the six boxes
 * under it. Optional, so the boost step, which shares this block, is unchanged.
 */
export interface PledgeIdentityVerify {
  onSendCode: () => void;
  sending: boolean;
  code: PledgeVerificationProps | null;
}

/**
 * The three fields the vote form asks for, on the pledge step.
 *
 * WHY THEY SIT ABOVE THE CARD. The vote this pledge is keyed to needs a name and an
 * email, and the prepare call at the press is authenticated, so a fan we cannot name
 * verifies here first (inline, B3) and the press stays inert until they have.
 *
 * ERRORS APPEAR AFTER A FIELD HAS BEEN LEFT, never while it is being typed into: the
 * validator runs on every keystroke to decide whether Continue is live, and showing its
 * answer as you type tells someone three characters into an address that it is invalid.
 * `NominationSignForm` behaves the same way (it validates on blur, then re-validates on
 * change only once a field is already in error).
 */
export function PledgeIdentityBlock({
  fields,
  onFields,
  /*
   * The two strings that differ between the pledge and boost takeovers. Defaults
   * are the pledge copy, so every existing mount is byte-identical; the boost step
   * passes its own so the block reads "Who is boosting" over the same three fields
   * and the same validation.
   */
  heading = COPY.identityHeading,
  emailNote = COPY.identityEmailNote,
  verify,
  pending = false,
}: PledgeIdentityProps & {
  heading?: string;
  emailNote?: string;
  verify?: PledgeIdentityVerify;
  /** The step's data is not here yet (a frame's first paint): the fields and Send code render disabled and pulsing (`pendingProps`). */
  pending?: boolean;
}) {
  const [touched, setTouched] = useState<Record<keyof PledgeIdentityFields, boolean>>({
    firstName: false,
    lastName: false,
    email: false,
  });
  const identity = pledgeIdentityState(fields);

  const issueFor = (
    field: keyof PledgeIdentityFields,
    ...issues: PledgeIdentityIssue[]
  ): string | null => {
    if (!touched[field]) return null;
    const hit = issues.find((issue) => identity.issues.includes(issue));
    return hit ? IDENTITY_ISSUE_COPY[hit] : null;
  };

  const firstNameError = issueFor("firstName", "first-name");
  const lastNameError = issueFor("lastName", "last-name");
  const emailError = issueFor("email", "email-missing", "email-format", "email-length");

  const field = (
    key: keyof PledgeIdentityFields,
    label: string,
    error: string | null,
    extra: { type?: string; wide?: boolean; note?: string; autoComplete: string }
  ) => (
    <label className={extra.wide ? `${s.pledgeField} ${s.pledgeFieldWide}` : s.pledgeField}>
      <span className={s.pledgeFieldLabel}>{label}</span>
      <input
        {...pendingProps(!pending, error ? `${s.pledgeFieldInput} ${s.pledgeFieldInvalid}` : s.pledgeFieldInput)}
        type={extra.type ?? "text"}
        autoComplete={extra.autoComplete}
        data-testid={`pledge-identity-${key}`}
        value={fields[key]}
        /* A code is out for THIS address; editing it would verify one email and pledge
           under another. "Change email" is the way back. */
        readOnly={!!verify?.code}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onFields({ ...fields, [key]: event.target.value })}
        onBlur={() => setTouched((previous) => ({ ...previous, [key]: true }))}
      />
      {error ? (
        <p className={s.pledgeFieldError} role="alert">
          {error}
        </p>
      ) : extra.note ? (
        <p className={s.pledgeFieldLabel} style={{ margin: "5px 0 0" }}>
          {extra.note}
        </p>
      ) : null}
    </label>
  );

  return (
    <div className={s.pledgeIdentity} data-testid="pledge-identity">
      <p className={s.pledgeIdentityHead}>{heading}</p>
      <div className={s.pledgeIdentityGrid}>
        {field("firstName", COPY.identityFirstNameLabel, firstNameError, {
          autoComplete: "given-name",
        })}
        {field("lastName", COPY.identityLastNameLabel, lastNameError, {
          autoComplete: "family-name",
        })}
        {field("email", COPY.identityEmailLabel, emailError, {
          type: "email",
          wide: true,
          autoComplete: "email",
          note: emailNote,
        })}
      </div>

      {verify?.code ? (
        <section className={s.pledgeVerifyInline} data-testid="pledge-email-verification">
          <p className={s.pledgeVerifyLead}>
            {COPY.identityVerificationLead}{" "}
            <strong className={s.pledgeVerifyEmail}>{verify.code.email}</strong>.
          </p>
          <div className={s.pledgeOtpFields}>
            <OtpInput length={6} onComplete={verify.code.onComplete} disabled={verify.code.isLoading} />
          </div>
          {verify.code.error ? (
            <p className={s.pledgeFieldError} role="alert">
              {verify.code.error}
            </p>
          ) : null}
          <button
            type="button"
            className={s.btnGhost}
            onClick={verify.code.onBack}
            disabled={verify.code.isLoading}
          >
            {COPY.identityVerificationBack}
          </button>
        </section>
      ) : verify ? (
        <div className={s.pledgeSendCodeRow}>
          <button
            type="button"
            {...pendingProps(!pending, s.btnSecondary)}
            onClick={() =>
              identity.valid ? verify.onSendCode() : setTouched({ firstName: true, lastName: true, email: true })
            }
            disabled={pending || verify.sending}
          >
            {verify.sending ? COPY.sendingCode : COPY.sendCode}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ── Step: the pledge ─────────────────────────────────────────────── */

/* The identity block before the step's data: empty, its fields and Send code pending. */
const NO_FIELDS: PledgeIdentityFields = { firstName: "", lastName: "", email: "" };
const noop = () => {};
const PENDING_VERIFY: PledgeIdentityVerify = { onSendCode: noop, sending: false, code: null };

export interface PledgeAmountStepProps {
  /**
   * The step's data is not in yet (the static frame's first paint, built at deploy): the same
   * card, every text that names or counts data pulsing, every control rendered pending. Signed in
   * or out is the layout hint's (`html[data-auth=in]`), as while the viewer part loads.
   */
  pending?: boolean;
  /** Null only while `pending`. */
  speaker: Speaker | null;
  show: Show | null;
  beneficiaryState: NominationBeneficiaryState;
  /** "Try again" on a failed beneficiary read is in flight. */
  beneficiaryRetrying?: boolean;
  /** The cause the fan picked, when the nomination has more than one. Defaults to the primary. */
  selectedBeneficiary?: NominationBeneficiaryOption | null;
  /** Present when there is a choice to make; the cause card's selector renders only with two or more causes. */
  onPickBeneficiary?: (organizationId: string) => void;
  /** page_config's presets, unbounded on the way in and filtered before render. */
  configuredPresets?: number[] | null;
  amountCents: number | null;
  onAmount: (cents: number | null) => void;
  isPublic: boolean;
  onIsPublic: (next: boolean) => void;
  /** Real aggregates, or null while unknown. Never a zero standing in for unknown. */
  stats?: { totalAmountCents: number; uniqueBackers: number } | null;
  /** The pair chip over the card (the frame's hole, `StepPairChip`). */
  chip?: ReactNode;
  /** The recent public backers' line under the amounts (the frame's hole, `RecentPledgeLine`). */
  recent?: ReactNode;
  /**
   * The viewer part has not answered (`PledgeForm`): the hint (`html[data-auth=in]`) picks the
   * geometry, the identity block signed out, the card form's pulse signed in, so a signed-in fan
   * never sees the fields first.
   */
  viewerPending?: boolean;
  /**
   * The identity fields, when the flow holds none (AR-1). Absent for a fan we already
   * know, which is why they are a prop rather than local state: whether to ask is the
   * flow's question, not this step's.
   */
  identity?: PledgeIdentityProps | null;
  /**
   * Who the flow already knows this fan to be, for the case `identity` is absent.
   *
   * NOT A SECOND WAY TO ASK — it is what the step says when there is nothing to ask. A
   * signed-in fan proved their address at the auth layer, so the three fields and the
   * code step are both wrong for them; this one line states which identity the pledge and
   * its vote are about to be keyed to, which is the only thing those fields were
   * establishing. Null when the flow holds no identity worth naming, and the step then
   * carries nothing at all here (the pre-AR-1 behaviour for an unknown fan).
   */
  signedInAs?: { name: string; email: string } | null;
  /** The outstanding code. Renders inline under the email (B3), never as a takeover. */
  verification?: PledgeVerificationProps | null;
  /** Sends the code. With `identity`, the block offers "Send code" beside the email. */
  onSendCode?: () => void;
  sendingCode?: boolean;
  /**
   * True when continuing will also create this fan's vote. NOT the same condition as
   * `identity`: a signed-in fan who has not voted types nothing and still has a vote
   * cast in their name, and is told so.
   */
  castsVote?: boolean;
  /**
   * True once this fan's vote is written, which FREEZES the public-name choice.
   *
   * The two writes happen at different moments and the signature endpoint will not update
   * an existing signature's listing, so a fan who stepped back and flipped the toggle
   * would leave the vote listed one way and the pledge the other.
   */
  publicChoiceLocked?: boolean;
  /** The vote write is in flight. Both forward controls hold while it is. */
  committing?: boolean;
  /** A refusal from the vote write, which stops the submission rather than riding past it. */
  commitError?: string | null;
  /**
   * The card fields (Stripe's PaymentElement and the terms the press affirms), composed
   * by the flow inside `<Elements>`. The step renders them beside the press, which is
   * what makes the pledge one screen (D6): there is no separate pay step to review.
   */
  cardSlot?: ReactNode;
  /** A notice the press produced (a refusal, a late confirmation), shown above it. */
  pressNotice?: ReactNode;
  /** The press is running: prepare, consent, card. The step stays mounted throughout. */
  submitting?: boolean;
  /**
   * The press's checklist under the button, one line per real part of the press (card, vote,
   * save, confirm), from `pledgeProgressLines`. Empty or absent: no press, no list.
   */
  pressProgress?: PledgeProgressLine[];
  /** Stripe.js and the card element have loaded. The press holds until they have. */
  cardReady?: boolean;
  /**
   * Will the commit chokepoint take a pledge now? False once a pledge is in flight or
   * a late verdict is pending: the card may already be saved, so a second press would
   * prepare a second pledge over it.
   */
  canSubmit?: boolean;
  /** The press. The flow validates the card, settles identity and runs the commit. */
  onContinue: () => void;
  /** Leaving without pledging: "Back" (or "Skip for now" on the journey, C1) and where it goes. Null only while `pending`. */
  exit: { href: string; label: string } | null;
}

export function PledgeAmountStep({
  pending = false,
  speaker,
  show,
  beneficiaryState,
  beneficiaryRetrying = false,
  selectedBeneficiary,
  onPickBeneficiary,
  configuredPresets,
  amountCents,
  onAmount,
  isPublic,
  onIsPublic,
  stats,
  chip,
  recent,
  viewerPending = false,
  identity,
  signedInAs,
  verification,
  onSendCode,
  sendingCode = false,
  castsVote = false,
  publicChoiceLocked = false,
  committing = false,
  commitError,
  cardSlot,
  pressNotice,
  submitting = false,
  pressProgress,
  cardReady = true,
  canSubmit = true,
  onContinue,
  exit,
}: PledgeAmountStepProps) {
  const [customValue, setCustomValue] = useState("");
  /* The custom field is always on screen (GoFundMe's big amount box). A typed value is
     the choice, so the presets read unchecked while it holds one. */
  const customActive = customValue.trim() !== "";

  const presets = pledgeAmountPresets(configuredPresets);
  const amount = pledgeAmountState(amountCents);
  const beneficiaryList = beneficiaryState.status === "ready" ? beneficiaryState.beneficiary : null;
  const causes = beneficiaryOptions(beneficiaryList);
  const beneficiary: NominationBeneficiaryOption | null = selectedBeneficiary ?? causes[0] ?? null;
  const titlePairs = pending
    ? PENDING_TITLE_PAIRS
    : pledgeTitlePairs({
        totalCents: stats?.totalAmountCents ?? null,
        backers: stats?.uniqueBackers ?? null,
        guestName: speaker?.name ?? "",
        showName: show?.name ?? "",
        beneficiaryName: beneficiary?.organization.name ?? null,
        amountCents: amount.valid ? amount.amountCents : null,
        earmarkCents: amount.valid ? amount.earmarkCents : null,
      });
  /*
   * THE BOARD IS CLAIMED IN THE LEAD, NOT THE TITLE (P6 item 11).
   *
   * There used to be an `isFirstBacker` fork on the heading too. `stats` absent means the
   * aggregate read has not answered, and treating that as zero told every fan on every
   * nomination that theirs was the first pledge — in the largest type on the screen. The
   * three-state choice survives where it belongs, inside `amountLeadFor`, which has a
   * branch for not knowing; the title is now one fixed sentence that claims nothing.
   */

  /* ── The radiogroup's keyboard model: the presets only ──────────── */
  const optionCount = presets.length;
  const optionRefs = useRef<Array<HTMLElement | null>>([]);
  /* The pay column outgrows a laptop window once the card form mounts; its stylesheet
     reads this height to keep the press reachable (see `.pledgeColPay`). */
  const payColumnRef = useRef<HTMLDivElement>(null);
  usePublishedHeight(payColumnRef, "--pay-h");
  const selectedIndex = customActive ? -1 : presets.findIndex((cents) => cents === amountCents);
  /* Nothing chosen puts the single Tab stop on the first option, so the group is
     reachable at all on first paint. */
  const rovingIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const selectOption = (index: number) => {
    setCustomValue("");
    onAmount(presets[index]);
    // Focus follows selection, which is what makes arrow keys feel like a radiogroup
    // rather than like a listbox someone has to activate.
    requestAnimationFrame(() => optionRefs.current[index]?.focus());
  };

  /*
   * The gate is the BENEFICIARY, not only the amount. D4 makes the beneficiary
   * part of the terms the consent hashes, so a pledge cannot be prepared without
   * one — and an amount-only gate would land the fan on a payment step with no
   * form, no spinner and nothing explaining either.
   *
   * AR-1 adds the IDENTITY to the same gate, for the same shape of reason: the vote
   * this step writes needs a name and an email, and continuing without them would
   * fail at the write rather than at the button. The validator is the one in
   * `pledgeLogic`, so the button and the submission cannot disagree about what counts
   * as a usable address.
   */
  const identityOk = !identity || pledgeIdentityState(identity.fields).valid;
  const busy = committing || submitting;
  /*
   * A fan the flow cannot name yet (the identity fields are on screen) verifies first.
   * The press says so and stays inert until the code is checked; the flow then drops the
   * fields and the press reads "Pledge $X" (B3).
   */
  const awaitingVerification = pending || !!identity;
  /* The pay column waits on the layout hint: before the step's data, or while the viewer part loads. */
  const payPending = pending || viewerPending;
  const canContinue =
    amount.valid && !!beneficiary && identityOk && !busy && cardReady && canSubmit && !awaitingVerification;

  /*
   * WHY THE NOTE NAMES THE BLOCKER RATHER THAN ONLY THE AMOUNT.
   *
   * Three gates disable Continue and only one of them used to speak. The identity
   * fields validate on blur, so a fan who has chosen an amount and left a name
   * untouched sees no field error AND no note — a dead button with no explanation,
   * which is the one thing this step was built not to do. The order is the order the
   * fan meets them; the beneficiary is left out because its own card states its state.
   */
  const blockedReason = busy || pending ? null : !amount.valid && amount.reason === "empty" ? COPY.amountEmpty : null;

  return (
    <div
      className={s.stepWrap}
      {...skeletonId("nominate-step")}
      {...skeletonTarget("nominate-step")}
      aria-busy={pending || undefined}
      aria-label={pending ? "Loading this step" : undefined}
    >
      {chip}
      <div className={`${s.stepCardPledge} ${s.pledgeOneScreen}`}>
        {/* The rotating headline (item 19). Its pairs drop any fact the board has not
            answered, which is what `amountLeadFor`'s three states used to guard. */}
        <PledgeTitle pairs={titlePairs} pending={pending} />

        {/* ONE SCREEN (D6): the choices on the left, the card and the press on the right,
            sticky on a desktop so the button stays beside whatever the fan is reading. */}
        <div className={s.pledgeColumns}>
        <div className={s.pledgeColMain}>


        {/*
         * A REAL radiogroup, not a row of buttons wearing radio roles (§8.3-13).
         * Selection is exclusive, so it gets the arrow keys and a roving tabindex a
         * radiogroup owes: one Tab stop for the whole group, arrows to move, and the
         * custom option inside the group because it is the same single choice.
         *
         * `selectedIndex` is -1 when nothing is chosen, and the roving stop then
         * falls on the first option — otherwise the group is unreachable by keyboard
         * on first paint.
         */}
        <div
          className={s.pledgeTiles}
          role="radiogroup"
          aria-label="Pledge amount"
          onKeyDown={(event) => {
            const next = nextRadioIndex(event.key, selectedIndex, optionCount);
            if (next === null) return;
            event.preventDefault();
            selectOption(next);
          }}
        >
          {presets.map((cents, index) => {
            const selected = !customActive && amountCents === cents;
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
                {...pendingProps(!pending, selected ? `${s.pledgeTile} ${s.pledgeTileOn}` : s.pledgeTile)}
                onClick={() => selectOption(index)}
              >
                {pending ? <TextBone text="$100" /> : formatPledgeMoney(cents)}
                {!pending && cents === PLEDGE_SUGGESTED_CENTS ? (
                  <span className={s.pledgeTileSuggested}>{COPY.amountSuggested}</span>
                ) : null}
              </button>
            );
          })}

        </div>

        {/* The field, outside the group: its own Tab stop, its own label, and the arrow
            keys belong to its caret rather than to the option row. */}
        <label className={customActive ? `${s.pledgeCustomField} ${s.pledgeCustomFieldOn}` : s.pledgeCustomField}>
          <span className={s.pledgeCustomPrefix} aria-hidden="true">
            $<span className={s.pledgeCustomCurrency}>USD</span>
          </span>
          <input
            {...pendingProps(!pending, s.pledgeCustomInput)}
            aria-label={COPY.amountCustomFieldLabel}
            inputMode="decimal"
            placeholder="0"
            data-testid="pledge-custom-amount"
            value={customValue}
            onChange={(event) => {
              setCustomValue(event.target.value);
              onAmount(parsePledgeAmountInput(event.target.value));
            }}
          />
        </label>

        {recent}

        {/*
         * The bounds come from the shared source (D13) and are stated when the
         * amount is out of them, so a refused figure explains itself instead of
         * disabling Continue silently.
         */}
        {amount.reason === "below-min" || amount.reason === "above-max" ? (
          <p className={s.pledgeAmountNote} role="status">
            {COPY.amountBoundsLabel}
          </p>
        ) : null}

        {/*
         * The receipt. Both figures exact, for THIS amount: a rate would be wrong below
         * $10, where the 50c fee floor is what applies.
         *
         * THREE ROWS AND A CONDITION LINE (P6 items 15, 16, 17). What left:
         *
         *  - The "Charged when" ROW became the condition LINE at the foot of the same
         *    block, because the sharpened sentence (`LINES.chargedWhen`) is a whole
         *    sentence about this pairing and a right-aligned money column is the wrong
         *    shape for one.
         *  - The fee's authorized clause, which used to render underneath as its own
         *    paragraph ("You authorize dLogos to retain $0.50 of that amount as its
         *    platform fee"), is GONE FROM THE DISPLAY ONLY. It is still in the hashed
         *    consent preimage — `buildPledgeConsentText` composes `PLEDGE_CONSENT_CLAUSES.fee`
         *    into the artifact the fan affirms on the next step, and the terms panel there
         *    renders that artifact verbatim. So the authorization is unchanged; what went
         *    is a second, duplicated rendering of it two rows below the figure it names.
         *    The tooltip on the fee row now answers the question that paragraph was really
         *    being asked, which is what the fee BUYS.
         */}
        {/*
         * THE CAUSE AND THE RECEIPT, ONE PLACE (`.pledgeBenSlot`). The frame reserves both
         * before the data; a nomination with no cause fills that place with its empty state,
         * held at the reserved height by a hidden copy of the pulses, so the card never shrinks.
         * Several causes add nothing: the card's name line is their selector (`CauseSelect`).
         */}
        <div className={s.pledgeBenSlot}>
          {pending ? (
            <div>
              <BeneficiaryPulse />
              <ReceiptPulse />
            </div>
          ) : beneficiary ? (
            <div>
              <PledgeBeneficiaryCard
                beneficiary={beneficiary}
                earmarkCents={amount.valid ? amount.earmarkCents : undefined}
                causes={causes}
                onPick={onPickBeneficiary}
              />
              {amount.valid ? (
                <dl className={s.pledgeReceipt} data-testid="pledge-receipt">
                  <div className={`${s.pledgeReceiptRow} ${s.pledgeReceiptTotal}`}>
                    <dt className={s.pledgeReceiptLabel}>{COPY.receiptYouPledge}</dt>
                    <dd className={s.pledgeReceiptValue}>{formatPledgeMoney(amount.amountCents)}</dd>
                  </div>
                  <div className={s.pledgeReceiptRow}>
                    <dt className={s.pledgeReceiptLabel}>
                      {COPY.receiptEarmark} {beneficiary.organization.name}
                    </dt>
                    <dd className={s.pledgeReceiptValue}>{formatPledgeMoney(amount.earmarkCents)}</dd>
                  </div>
                  <div className={s.pledgeReceiptRow}>
                    <dt className={s.pledgeReceiptLabel}>
                      {COPY.receiptFee}
                      <FeeTooltip />
                    </dt>
                    <dd className={s.pledgeReceiptValue}>{formatPledgeMoney(amount.feeCents)}</dd>
                  </div>
                </dl>
              ) : null}
            </div>
          ) : (
            <>
              <div className={s.pledgeBenSizer} aria-hidden="true">
                <BeneficiaryPulse />
                <ReceiptPulse />
              </div>
              <BeneficiaryFallback state={beneficiaryState} retrying={beneficiaryRetrying} />
            </>
          )}
        </div>

        {/*
         * Who is pledging (AR-1). The fields for a fan the flow does not know; for one it
         * does, a single acknowledgment of the identity being used. Never both, and never
         * a code step for the second — see `signedInAs` for why re-verifying a signed-in
         * address is a question the auth layer has already answered.
         */}
        {/* The fields themselves sit in the pay column (2026-10-07 review): first the
            email, then the card in the same place. */}
        {payPending ? (
          <PledgingAsPulse />
        ) : !identity && signedInAs ? (
          <p className={s.pledgeIdentityKnown} data-testid="pledge-identity-known">
            {LINES.pledgingAs(signedInAs.name, signedInAs.email)}
          </p>
        ) : null}

        {/* O3, asked BEFORE the pledge is prepared, so the state the fan chose is
            the state the consent snapshot records. The note is the consent's own
            clause, not a paraphrase of it. */}
        <label className={s.pledgeToggle}>
          {/* Checked means private: the box opts out (GoFundMe's "Don't show my name"). */}
          <input
            type="checkbox"
            {...pendingProps(!pending, s.pledgeToggleBox)}
            checked={!isPublic}
            disabled={pending || publicChoiceLocked}
            data-testid="pledge-public-toggle"
            onChange={(event) => onIsPublic(!event.target.checked)}
          />
          <span>
            <span className={s.pledgeToggleLabel}>
              {COPY.publicToggleLabel}
              {pending ? (
                <InfoIconPulse size={15} />
              ) : (
                <NameChoiceTooltip text={PLEDGE_CONSENT_CLAUSES.identity(isPublic, beneficiary?.organization.name ?? "the beneficiary")} />
              )}
            </span>
            {/*
             * ONE TOGGLE, TWO WRITES (AR-1). It sets the pledge's `is_public` and the
             * vote's public listing together, so the note says so where the choice is
             * made. Two toggles for one act would let the two writes disagree about the
             * same person's choice, and a fan would have no way to tell which answer
             * their name is listed under.
             */}
            {/* Always one note, so the line under the toggle keeps its place: the frame (before the
                data) and a press that writes the vote say the choice sets both listings; a vote
                that already exists says it sets the pledge's. */}
            {publicChoiceLocked ? (
              <span
                className={s.pledgeToggleNote}
                style={{ display: "block" }}
                data-testid="pledge-public-locked"
              >
                {COPY.publicToggleLockedNote}
              </span>
            ) : pending || castsVote ? (
              <span className={s.pledgeToggleNote} style={{ display: "block" }}>
                {COPY.publicToggleVoteNote}
              </span>
            ) : (
              <span className={s.pledgeToggleNote} style={{ display: "block" }} data-testid="pledge-public-voted">
                {COPY.publicToggleVotedNote}
              </span>
            )}
          </span>
        </label>

        <HowPledgingWorks />
        </div>

        <div ref={payColumnRef} className={s.pledgeColPay} data-testid="pledge-pay-column">
        {/* Signed in by the hint, their part not in: the signed-in geometry, pulsing, in place of this. */}
        <div className={payPending ? "[html[data-auth=in]_&]:hidden" : undefined}>
        {/*
         * FIRST THE EMAIL, THEN THE CARD (2026-10-07 review). A fan the flow cannot name
         * sees "Who is pledging" here, and its Send code is the only action; once the code
         * is checked the flow drops the fields and the card form takes their place, with
         * the press under it. No disabled press and no sentence explaining it.
         */}
        {pending || identity ? (
          <PledgeIdentityBlock
            {...(identity ?? { fields: NO_FIELDS, onFields: noop })}
            verify={pending ? PENDING_VERIFY : onSendCode ? { onSendCode, sending: sendingCode, code: verification ?? null } : undefined}
            pending={pending}
          />
        ) : (
          cardSlot
        )}

        {pressNotice}

        {/* The press's refusal (a declined card, a failed vote write), where it was pressed. */}
        {commitError ? (
          <PledgeNotice body={commitError} tone="error" testId="pledge-vote-error" />
        ) : null}

        <div className={s.pledgePressActions}>
          {awaitingVerification ? null : (
            /*
             * GOLD, because this is the pledge button (P6 item 8). The fill is
             * `BACKING_FILL_PLEDGE`, the same one the nomination page's backing row paints,
             * so a fan meets one colour for one act across both surfaces.
             */
            <button
              type="button"
              className={`${s.btnPledge} ${s.pledgePress} ${BACKING_FILL_PLEDGE}`}
              onClick={onContinue}
              disabled={!canContinue}
              data-testid="pledge-press"
            >
              {submitting
                ? COPY.paySubmitting
                : committing
                  ? COPY.votingBusy
                  : amount.valid
                    ? LINES.pledgeButton(formatPledgeMoney(amount.amountCents))
                    : COPY.pledgeButtonEmpty}
              {busy ? (
                <LoaderCircle size={16} className={s.pledgeSpin} aria-hidden="true" data-testid="pledge-press-spinner" />
              ) : (
                <ArrowRight size={16} aria-hidden="true" />
              )}
            </button>
          )}
          {awaitingVerification ? null : <PledgeProgress lines={pressProgress ?? []} />}
          {blockedReason ? <p className={s.pledgeSubNote}>{blockedReason}</p> : null}
          {/* One quiet line: the condition (no date is invented, S23) and who handles the card. */}
          <p className={s.pledgeFinePrint} data-testid="pledge-fine-print">
            {pledgeChargeSentence(null)}
            {awaitingVerification ? null : ` ${COPY.payProcessor}`}
          </p>
          {/* A link, held while the press runs (the card may be mid-confirm). */}
          {exit ? (
            <SiteLink
              className={s.btnQuiet}
              href={exit.href}
              scroll={false}
              // The takeover's hand-back to its caller goes back through history when it can (`flowExit.ts`).
              onClick={(e) => onExitClick(e, exit.href)}
              aria-disabled={busy || undefined}
              tabIndex={busy ? -1 : undefined}
              style={busy ? { pointerEvents: "none", opacity: 0.55 } : undefined}
            >
              {exit.label}
            </SiteLink>
          ) : (
            <ExitPulse />
          )}
        </div>
        </div>
        {payPending ? (
          <div className="hidden [html[data-auth=in]_&]:block">
            <SignedInPayPulse exit={exit} />
          </div>
        ) : null}
        </div>
        </div>
      </div>
    </div>
  );
}
