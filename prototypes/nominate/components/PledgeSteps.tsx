import { LEGACY_PLEDGE_COPY as COPY, LEGACY_PLEDGE_LINES as LINES } from "./legacyPledgeCopy";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Info, MailCheck } from "lucide-react";
import { PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { OtpInput } from "@/components/ui/otp-input";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
import { BACKING_FILL_PLEDGE } from "@/components/nomination/backingButtonFill";
import { HOW_PLEDGING_WORKS, PLEDGE_CONSENT_CLAUSES } from "@/lib/pledging/copy";
import { formatConsentMoney } from "@/lib/pledging/shared";
import type {
  NominationBeneficiary,
  NominationBeneficiaryState,
} from "@/components/podcast/pledging/useNominationBeneficiary";
import { imageUrlOr } from "@/lib/images/renderable";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import { PairChip } from "./PairChip";
import type { Show, Speaker } from "./data";
import { initialsOf } from "./logic";
import {
  PLEDGE_REGISTERING_LINES,
  amountLeadFor,
  formatPledgeMoney,
  nextRadioIndex,
  parsePledgeAmountInput,
  pledgeAmountPresets,
  pledgeAmountState,
  pledgeChargeSentence,
  pledgeIdentityState,
  type PledgeIdentityFields,
  type PledgeIdentityIssue,
} from "./pledgeLogic";

/**
 * The pledge takeover's two money steps.
 *
 * The surface is a rewrite; the MECHANISMS are `PhaseOnePledgeFlow`'s and are
 * carried deliberately, each with the reason it cannot change (dossier §1.3):
 * the beneficiary is read and never chosen, its logo is null rather than podcast
 * artwork, `set_by_role` is the only thing that licenses "chosen by the show",
 * the fee is a computed figure and never a rate, the expiry comes from the
 * server's row or is not named, and the consent text is the server's own string
 * with no local recompose.
 *
 * What is new is the register (this file's own stylesheet, so the two staged
 * flows cannot drift) and the accessibility posture: the amount presets are a
 * real radiogroup rather than colour-only selection, and every refusal is a
 * sentence rather than a disabled button.
 */

/**
 * A renderable logo, or null. Never `imageUrlOr`'s default fallback, which is
 * `/images/podcast_banner.png` — an organization with no logo would render
 * podcast artwork on a charity.
 */
function organizationLogoUrl(imageUrl: string | null | undefined): string | null {
  return imageUrl ? imageUrlOr(imageUrl, "") || null : null;
}

/* ── The beneficiary, read-only (D4) ──────────────────────────────── */

export function PledgeBeneficiaryCard({
  beneficiary,
  earmarkCents,
}: {
  beneficiary: NominationBeneficiary;
  /** Named only once there is a valid amount; a $0 earmark is not a fact. */
  earmarkCents?: number;
}) {
  const organization = beneficiary.organization;
  const logo = organizationLogoUrl(organization.image_url);
  const [failedLogoSrc, setFailedLogoSrc] = useState<string | null>(null);

  const logoFailed = !!logo && failedLogoSrc === logo;

  return (
    <div className={s.pledgeBeneficiary} data-testid="pledge-beneficiary">
      <span className={s.pledgeBenRing}>
        <span className={s.pledgeBenInner}>
          {logo && !logoFailed ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logo}
              alt={`${organization.name} logo`}
              loading="lazy"
              onError={() => setFailedLogoSrc(logo ?? null)}
              className={s.pledgeBenLogo}
            />
          ) : (
            <span aria-hidden="true">{initialsOf(organization.name)}</span>
          )}
        </span>
      </span>
      <div className={s.pledgeBenBody}>
        <div className={s.pledgeBenEyebrow}>
          {COPY.beneficiaryLabel}
          <span className={s.pledgeBenRole}>
            {/*
             * An admin's choice must never be described as the host's. The role
             * is the only thing that licenses the second wording, and both
             * PhaseOnePledgeFlow suites pin it.
             */}
            {beneficiary.set_by_role === "podcaster"
              ? COPY.beneficiaryByShow
              : COPY.beneficiaryByAdmin}
          </span>
        </div>
        <p className={s.pledgeBenName}>{organization.name}</p>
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
        {organization.display_description ? (
          <p className={s.pledgeBenLine}>{organization.display_description}</p>
        ) : null}
        {/* Named only once there is a valid amount: a $0 earmark is not a fact. */}
        {earmarkCents !== undefined && earmarkCents > 0 ? (
          <p className={s.pledgeBenRelease}>
            {LINES.releasedTo(formatPledgeMoney(earmarkCents), organization.name)}
          </p>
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
    </div>
  );
}

/**
 * The beneficiary's non-ready states, kept apart for the reason the hook keeps
 * them apart: "unconfigured" is a claim about the nomination and "unreachable" is
 * a claim about us, and telling a fan on a dropped connection that someone's
 * campaign is closed to pledges is a false statement about a third party.
 */
function BeneficiaryFallback({ state }: { state: NominationBeneficiaryState }) {
  if (state.status === "loading") {
    return (
      <div className={s.pledgeNotice} role="status" data-testid="beneficiary-loading">
        {COPY.beneficiaryLoading}
      </div>
    );
  }
  if (state.status === "unconfigured") {
    return (
      <div
        className={`${s.pledgeNotice} ${s.pledgeNoticeWarn}`}
        data-testid="beneficiary-unavailable"
      >
        {state.message}
        <p className={s.pledgeToggleNote}>{COPY.beneficiaryUnaffected}</p>
      </div>
    );
  }
  if (state.status === "unreachable") {
    return (
      <div className={s.pledgeNotice} data-testid="beneficiary-unreachable">
        {state.message}
        <div className={s.pledgeNoticeAction}>
          <button type="button" className={s.btnQuiet} onClick={state.retry}>
            {COPY.beneficiaryRetry}
          </button>
        </div>
      </div>
    );
  }
  return null;
}

/**
 * Why the platform fee exists, on the row that charges it (P6 item 15).
 *
 * UNCONTROLLED, and it brings its OWN `TooltipProvider`. Radix throws
 * "Tooltip must be used within TooltipProvider" when one is missing, and that throw takes
 * the whole React tree down rather than degrading — it is what made a shipped admin tab
 * unreachable earlier this cycle. This surface is a bare-layout prototype route with no
 * app-level provider above it, so the provider travels with the trigger instead of being
 * assumed.
 *
 * The trigger is a real `<button type="button">` so the fee's reason is reachable by
 * keyboard: Radix opens on focus as well as hover, and an icon that only answers a mouse
 * is a fact withheld from anyone not using one.
 */
function FeeTooltip() {
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className={s.pledgeFeeInfo}
            aria-label={COPY.receiptFeeTooltipLabel}
            data-testid="pledge-fee-info"
          >
            <Info size={14} aria-hidden="true" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[17rem] text-[12.5px] leading-relaxed">
          {COPY.receiptFeeTooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** The mechanism, from the ONE copy source (D5). Never restated here. */
export function HowPledgingWorks() {
  return (
    <details className={s.pledgeTermsBlock}>
      <summary className={s.pledgeTermsSummary}>How pledging works</summary>
      <ul className={s.pledgeMechanism} data-testid="how-pledging-works">
        {HOW_PLEDGING_WORKS.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </details>
  );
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

/* ── The waiting moment (A1) ──────────────────────────────────────── */

/** How long each mechanism line holds before the next one takes over. */
const REGISTERING_LINE_MS = 2200;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * What a fan looks at while their pledge is being registered.
 *
 * THE GAP THIS FILLS is two sequential server calls — the vote write, then the
 * prepare that mints the SetupIntent and the server's consent sentence — with a
 * grey line of text across both of them. The founder's QA of the direct-pledge
 * path named it as the moment that feels broken, and asked for a designed wait.
 *
 * IT IS STATE-DRIVEN, NEVER TIMED. Both callers render it from the in-flight flag
 * of the work itself (`verification.isLoading`, `preparing`), so it is on screen
 * for exactly as long as the server takes and not one frame longer. The only
 * timer here rotates the LINE inside the state; it cannot hold the panel open,
 * and it never advances past the last line, so a slow server settles on the
 * sentence that is still true rather than looping a claim that has been made.
 *
 * WHAT A SCREEN READER HEARS is one stable sentence, announced once. The rotating
 * line is `aria-hidden` for that reason: a live region that re-announces every
 * two seconds talks over the person it is meant to inform.
 *
 * Reduced motion holds the first line and never starts the interval; the module's
 * own `.root *` block zeroes the sweep and the bar without a rule here.
 */
export function PledgeRegistering({ speaker, show }: { speaker: Speaker; show: Show }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const id = window.setInterval(() => {
      /* Stops at the last line rather than cycling. A rotation that returns to
         "Registering your pledge with Stripe" after the card form is nearly ready
         would be describing work that finished. */
      setIndex((current) => Math.min(current + 1, PLEDGE_REGISTERING_LINES.length - 1));
    }, REGISTERING_LINE_MS);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className={s.pledgeRegistering} data-testid="pledge-registering">
      <div className={s.pledgeRegisteringMarks}>
        <PairChip speaker={speaker} show={show} />
      </div>

      <h2 className={s.pledgeRegisteringTitle}>{COPY.registeringTitle}</h2>

      {/* One announcement, once. See the docblock. */}
      <p className="sr-only" role="status" aria-live="polite">
        {COPY.registeringAnnouncement}
      </p>

      {/*
       * Keyed on the index so each line re-runs the entrance rather than
       * swapping in place, which reads as text glitching rather than advancing.
       */}
      <p key={index} className={s.pledgeRegisteringLine} aria-hidden="true">
        {PLEDGE_REGISTERING_LINES[index]}
      </p>

      <span className={s.pledgeRegisteringTrack} aria-hidden="true">
        <span className={s.pledgeRegisteringBar} />
      </span>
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

/**
 * The three fields the vote form asks for, on the pledge step.
 *
 * WHY THEY ARE HERE AND NOT ON THE PAY STEP. The pay step arms the authenticated
 * prepare call the moment it mounts, so a fan who had not identified themselves yet
 * would meet a 401 rendered as a refusal before they had a chance to type anything.
 * Identity above payment is also the shape the reference donate pages use.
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
}: PledgeIdentityProps & { heading?: string; emailNote?: string }) {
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
        className={error ? `${s.pledgeFieldInput} ${s.pledgeFieldInvalid}` : s.pledgeFieldInput}
        type={extra.type ?? "text"}
        autoComplete={extra.autoComplete}
        data-testid={`pledge-identity-${key}`}
        value={fields[key]}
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
    </div>
  );
}

/* ── Step: the pledge ─────────────────────────────────────────────── */

export interface PledgeAmountStepProps {
  speaker: Speaker;
  show: Show;
  beneficiaryState: NominationBeneficiaryState;
  /** page_config's presets, unbounded on the way in and filtered before render. */
  configuredPresets?: number[] | null;
  amountCents: number | null;
  onAmount: (cents: number | null) => void;
  isPublic: boolean;
  onIsPublic: (next: boolean) => void;
  /** Real aggregates, or null while unknown. Never a zero standing in for unknown. */
  stats?: { totalAmountCents: number; uniqueBackers: number } | null;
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
  verification?: {
    email: string;
    isLoading: boolean;
    error: string | null;
    onComplete: (code: string) => void;
    onBack: () => void;
  } | null;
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
  onContinue: () => void;
  onExit: () => void;
}

export function PledgeAmountStep({
  speaker,
  show,
  beneficiaryState,
  configuredPresets,
  amountCents,
  onAmount,
  isPublic,
  onIsPublic,
  stats,
  identity,
  signedInAs,
  verification,
  castsVote = false,
  publicChoiceLocked = false,
  committing = false,
  commitError,
  onContinue,
  onExit,
}: PledgeAmountStepProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const presets = useMemo(() => pledgeAmountPresets(configuredPresets), [configuredPresets]);
  const amount = pledgeAmountState(amountCents);
  const beneficiary = beneficiaryState.status === "ready" ? beneficiaryState.beneficiary : null;
  /*
   * THE BOARD IS CLAIMED IN THE LEAD, NOT THE TITLE (P6 item 11).
   *
   * There used to be an `isFirstBacker` fork on the heading too. `stats` absent means the
   * aggregate read has not answered, and treating that as zero told every fan on every
   * nomination that theirs was the first pledge — in the largest type on the screen. The
   * three-state choice survives where it belongs, inside `amountLeadFor`, which has a
   * branch for not knowing; the title is now one fixed sentence that claims nothing.
   */

  /* ── The radiogroup's keyboard model ───────────────────────────── */
  const customIndex = presets.length;
  const optionCount = presets.length + 1;
  const optionRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedIndex = customOpen
    ? customIndex
    : presets.findIndex((cents) => cents === amountCents);
  /* Nothing chosen puts the single Tab stop on the first option, so the group is
     reachable at all on first paint. */
  const rovingIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const selectOption = (index: number) => {
    if (index === customIndex) {
      setCustomOpen(true);
      setCustomValue("");
      onAmount(null);
    } else {
      setCustomOpen(false);
      setCustomValue("");
      onAmount(presets[index]);
    }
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
  const canContinue = amount.valid && !!beneficiary && identityOk && !committing;

  /*
   * WHY THE NOTE NAMES THE BLOCKER RATHER THAN ONLY THE AMOUNT.
   *
   * Three gates disable Continue and only one of them used to speak. The identity
   * fields validate on blur, so a fan who has chosen an amount and left a name
   * untouched sees no field error AND no note — a dead button with no explanation,
   * which is the one thing this step was built not to do. The order is the order the
   * fan meets them; the beneficiary is left out because its own card states its state.
   */
  const blockedReason = committing
    ? null
    : !amount.valid && amount.reason === "empty"
      ? COPY.amountEmpty
      : !identityOk
        ? COPY.identityIncomplete
        : null;

  /*
   * ── VERIFICATION IS THE STEP, not a field inside it (P6 item 24) ──
   *
   * It used to render as one more block in a long form: a heading, a line of note-sized
   * text and six small boxes, sitting between the identity fields and the public-name
   * toggle, under a Continue button that was present, disabled, and labelled "Waiting for
   * verification". A fan who had just been emailed a code had to find it, and the control
   * they were reaching for was visible the whole time while refusing to work.
   *
   * So the step HANDS ITSELF OVER while a code is outstanding. Three things follow from
   * that, and each is the point rather than a side effect:
   *
   *  - The code input is the only thing to do here, and `OtpInput` focuses its first box
   *    on mount, so the caret is already where the fan is about to type.
   *  - CONTINUE IS ABSENT, not disabled. A disabled primary is a promise the screen is not
   *    keeping; an absent one says the journey resumes when the code lands. The flow clears
   *    `verification` on success, which re-renders the full step with Continue live.
   *  - The amount is restated in one line, because the fan chose it a moment ago and a
   *    takeover that showed nothing of it would read as a different screen rather than a
   *    checkpoint inside this one.
   *
   * Placed after every hook, so the early return cannot change hook order between renders.
   */
  if (verification) {
    /*
     * A1. THE CODE HAS BEEN SUBMITTED and two server calls are running: the OTP
     * exchange, then the vote this pledge is keyed to. The screen used to hold
     * six disabled boxes through both, which reads as the code having been
     * rejected. The waiting panel takes the card instead, and it hands straight
     * over to the pay step's own — one unbroken wait from "code accepted" to
     * "card form ready".
     *
     * NO CONTROLS, rather than disabled ones. It is the same judgement this step
     * already makes about Continue while a code is outstanding: a disabled
     * primary is a promise the screen is not keeping, and there is genuinely
     * nothing to do here until the server answers.
     */
    if (verification.isLoading) {
      return (
        <div className={s.stepWrap}>
          <PairChip speaker={speaker} show={show} />
          <div className={s.stepCardPledge}>
            <PledgeRegistering speaker={speaker} show={show} />
          </div>
        </div>
      );
    }

    return (
      <div className={s.stepWrap}>
        <PairChip speaker={speaker} show={show} />
        <div className={s.stepCardPledge}>
          <section className={s.pledgeVerify} data-testid="pledge-email-verification">
            <span className={s.pledgeVerifyIcon} aria-hidden="true">
              <MailCheck size={22} />
            </span>
            <h2 className={s.stepTitlePledge}>{COPY.identityVerificationTitle}</h2>
            <p className={s.pledgeVerifyLead}>
              {COPY.identityVerificationLead}{" "}
              <strong className={s.pledgeVerifyEmail}>{verification.email}</strong>.
            </p>

            <div className={s.pledgeOtpFields}>
              <OtpInput
                length={6}
                onComplete={verification.onComplete}
                disabled={verification.isLoading}
              />
            </div>

            {verification.error ? (
              <p className={s.pledgeFieldError} role="alert">
                {verification.error}
              </p>
            ) : null}

            {/* Why there is no Continue on this screen, said rather than left to be noticed. */}
            <p className={s.pledgeVerifyNote}>{COPY.identityVerificationNote}</p>

            {amount.valid ? (
              <p className={s.pledgeVerifySummary}>
                {LINES.verifySummary(formatPledgeMoney(amount.amountCents))}
              </p>
            ) : null}
          </section>

          <div className={s.stepActions}>
            <button
              type="button"
              className={s.btnQuiet}
              onClick={onExit}
              disabled={verification.isLoading}
            >
              {COPY.exitWithoutPledging}
            </button>
            <div className={s.stepActionsEnd}>
              <button
                type="button"
                className={s.btnGhost}
                onClick={verification.onBack}
                disabled={verification.isLoading}
              >
                {COPY.identityVerificationBack}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCardPledge}>
        <h2 className={s.stepTitlePledge}>{COPY.amountTitle}</h2>
        {/* The three-state choice lives in pledgeLogic::amountLeadFor, so the state
            that claims nothing while the totals are unknown is pinned by a test. */}
        <p className={`${s.stepSub} ${s.stepSubLead}`}>{amountLeadFor(stats).lead}</p>

        {/*
         * THE CADENCE, AND ONLY ONE OF ITS TWO OPTIONS IS BUILT.
         *
         * Monthly is rendered `disabled` with its own badge and sentence rather than
         * hidden. Showing it declares where this is going; leaving it unselectable is
         * what stops a fan asking for a recurring charge and receiving a single one.
         * There is no state here on purpose — a selection that cannot change is not a
         * selection, and faking the wiring would leave a live-looking control for the
         * next reader to unpick. WIP: docs/features/pledging/architecture.md.
         */}
        <div className={s.pledgeCadence} role="radiogroup" aria-label={COPY.cadenceHeading}>
          <button
            type="button"
            role="radio"
            aria-checked
            data-testid="pledge-cadence-once"
            className={`${s.pledgeCadenceOpt} ${s.pledgeCadenceOn}`}
          >
            {COPY.cadenceOnce}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={false}
            disabled
            data-testid="pledge-cadence-monthly"
            className={s.pledgeCadenceOpt}
          >
            {COPY.cadenceMonthly}
            <span className={s.pledgeCadenceBadge}>{COPY.cadenceMonthlyBadge}</span>
          </button>
        </div>
        <p className={s.pledgeCadenceNote}>{COPY.cadenceMonthlyNote}</p>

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
                className={selected ? `${s.pledgeTile} ${s.pledgeTileOn}` : s.pledgeTile}
                onClick={() => selectOption(index)}
              >
                {formatPledgeMoney(cents)}
              </button>
            );
          })}

          {/*
           * The custom OPTION, always a radio and never the field itself.
           *
           * It was an `<input role="radio">`, which overrides a text box's own semantics:
           * a screen reader announced a radio where a fan had to type, and the value and
           * the selection were the same control. The conventional shape is what this is
           * now — an option inside the group, and a separately labelled field below it
           * once the option is chosen. `aria-checked` follows the OPTION being chosen,
           * which is honest even before an amount is typed.
           */}
          <button
            type="button"
            role="radio"
            aria-checked={customOpen}
            tabIndex={customIndex === rovingIndex ? 0 : -1}
            ref={(node) => {
              optionRefs.current[customIndex] = node;
            }}
            className={customOpen ? `${s.pledgeCustomBtn} ${s.pledgeTileOn}` : s.pledgeCustomBtn}
            onClick={() => selectOption(customIndex)}
          >
            {COPY.amountCustomLabel}
          </button>
        </div>

        {/* The field, outside the group: its own Tab stop, its own label, and the arrow
            keys belong to its caret rather than to the option row. */}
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
              data-testid="pledge-custom-amount"
              value={customValue}
              onChange={(event) => {
                setCustomValue(event.target.value);
                onAmount(parsePledgeAmountInput(event.target.value));
              }}
            />
          </label>
        ) : null}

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

        {beneficiary ? (
          <PledgeBeneficiaryCard
            beneficiary={beneficiary}
            earmarkCents={amount.valid ? amount.earmarkCents : undefined}
          />
        ) : (
          <BeneficiaryFallback state={beneficiaryState} />
        )}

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
        {amount.valid && beneficiary ? (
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
            {/* A div, not a p: a `dl`'s only permitted children are dt, dd and div. */}
            <div className={s.pledgeReceiptCondition} data-testid="pledge-charge-condition">
              {LINES.chargedWhen(speaker.name, show.name)}
            </div>
          </dl>
        ) : null}

        {/*
         * Who is pledging (AR-1). The fields for a fan the flow does not know; for one it
         * does, a single acknowledgment of the identity being used. Never both, and never
         * a code step for the second — see `signedInAs` for why re-verifying a signed-in
         * address is a question the auth layer has already answered.
         */}
        {identity ? (
          <PledgeIdentityBlock {...identity} />
        ) : signedInAs ? (
          <p className={s.pledgeIdentityKnown} data-testid="pledge-identity-known">
            {LINES.pledgingAs(signedInAs.name, signedInAs.email)}
          </p>
        ) : null}

        {/* O3, asked BEFORE the pledge is prepared, so the state the fan chose is
            the state the consent snapshot records. The note is the consent's own
            clause, not a paraphrase of it. */}
        <label className={s.pledgeToggle}>
          <input
            type="checkbox"
            className={s.pledgeToggleBox}
            checked={isPublic}
            disabled={publicChoiceLocked}
            data-testid="pledge-public-toggle"
            onChange={(event) => onIsPublic(event.target.checked)}
          />
          <span>
            <span className={s.pledgeToggleLabel}>{COPY.publicToggleLabel}</span>
            <span className={s.pledgeToggleNote} style={{ display: "block" }}>
              {/*
               * ONE source, and it is the LIVE beneficiary read, because before the
               * pledge is prepared there is no snapshot to render: the frozen name
               * arrives inside the server's consent text on the next step, and that
               * is the operative one. So this line is explicitly the live name, and
               * the hashed sentence beside the card is what the fan affirms — never
               * two versions of the same clause on one screen.
               */}
              {PLEDGE_CONSENT_CLAUSES.identity(
                isPublic,
                beneficiary?.organization.name ?? "the beneficiary"
              )}
            </span>
            {/*
             * ONE TOGGLE, TWO WRITES (AR-1). It sets the pledge's `is_public` and the
             * vote's public listing together, so the note says so where the choice is
             * made. Two toggles for one act would let the two writes disagree about the
             * same person's choice, and a fan would have no way to tell which answer
             * their name is listed under.
             */}
            {publicChoiceLocked ? (
              <span
                className={s.pledgeToggleNote}
                style={{ display: "block" }}
                data-testid="pledge-public-locked"
              >
                {COPY.publicToggleLockedNote}
              </span>
            ) : castsVote ? (
              <span className={s.pledgeToggleNote} style={{ display: "block" }}>
                {COPY.publicToggleVoteNote}
              </span>
            ) : null}
          </span>
        </label>

        {/* No date is invented here. Before an intent exists the window is
            described; the exact day arrives with the server's row (S23). */}
        <p className={s.pledgeNote}>{pledgeChargeSentence(null)}</p>

        <HowPledgingWorks />

        {/*
         * The vote write's refusal, stated where the fan pressed the button. It is not a
         * best-effort side effect here: the vote is the identity the pledge is keyed to,
         * so a failure stops the submission and says so rather than letting a fan meet a
         * 401 on the payment step.
         */}
        {commitError ? (
          <PledgeNotice body={commitError} tone="error" testId="pledge-vote-error" />
        ) : null}

        <div className={s.stepActions}>
          <button
            type="button"
            className={s.btnQuiet}
            onClick={onExit}
            disabled={committing}
          >
            {COPY.exitWithoutPledging}
          </button>
          <div className={s.stepActionsEnd}>
            {/*
             * GOLD, because this is the pledge button (P6 item 8). The fill is
             * `BACKING_FILL_PLEDGE`, the same one the nomination page's backing row paints,
             * so a fan meets one colour for one act across both surfaces; the shape is this
             * flow's own (`btnPledge`). See the import for why the two come from different
             * places.
             */}
            <button
              type="button"
              className={`${s.btnPledge} ${BACKING_FILL_PLEDGE}`}
              onClick={onContinue}
              disabled={!canContinue}
            >
              {committing ? COPY.votingBusy : COPY.amountContinue}
              {committing ? null : <ArrowRight size={16} aria-hidden="true" />}
            </button>
          </div>
        </div>
        {blockedReason ? (
          <p className={s.pledgeSubNote}>{blockedReason}</p>
        ) : null}
      </div>
    </div>
  );
}

/* ── Step: pay ────────────────────────────────────────────────────── */

/**
 * The submit half, inside `<Elements>` so it can reach `useStripe` / `useElements`.
 *
 * It does NOT own the sequence. `onSubmit` hands a bound `confirmSetup` to the
 * chokepoint (`lib/pledging/commitPledge.ts`), which records consent first, saves
 * the card second and waits third — so this component cannot reorder the money
 * path, and a second surface calling Stripe directly would be visible as an
 * import rather than as a subtle difference in behaviour.
 */
export function PledgePaymentForm({
  consentText,
  onSubmit,
  submitting,
  onBack,
  canSubmit,
}: {
  /** The SERVER's sentence. Absent means no terms panel and no submit. */
  consentText: string | null;
  onSubmit: (
    confirmSetup: () => Promise<{ error?: { message?: string; code?: string } | null }>
  ) => void;
  submitting: boolean;
  onBack: () => void;
  /** False once the card is saved: submitting again would be a second attempt. */
  canSubmit: boolean;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [complete, setComplete] = useState(false);
  const [elementError, setElementError] = useState<string | null>(null);

  return (
    <>
      <div className={s.pledgePayFrame}>
        <PaymentElement
          options={{ layout: "tabs" }}
          onChange={(event) => {
            setComplete(event.complete);
            const next =
              "error" in event && event.error
                ? (event.error as { message?: string }).message ?? null
                : null;
            setElementError(next);
          }}
        />

        {/*
         * The terms panel is the SERVER's sentence or nothing.
         *
         * No local recompose, deliberately: two composers is how a fan reads one
         * sentence and affirms another (a live organization name against its
         * frozen snapshot, a client-side date against the row's). When the server
         * sends none the chokepoint refuses to submit as well, so an absent panel
         * can never become a silent affirmation.
         */}
        {consentText ? (
          <details className={s.pledgeTermsBlock}>
            <summary className={s.pledgeTermsSummary}>{COPY.payTerms}</summary>
            <p className={`${s.pledgeTermsText} whitespace-pre-line`} data-testid="consent-text">
              {consentText}
            </p>
            <p className={s.pledgeTermsText}>{COPY.payProcessor}</p>
          </details>
        ) : null}
      </div>

      {elementError ? (
        <p className={s.pledgeAmountNote} role="alert">
          {elementError}
        </p>
      ) : null}

      <div className={s.stepActions}>
        <button type="button" className={s.btnGhost} onClick={onBack} disabled={submitting}>
          {COPY.payBack}
        </button>
        <div className={s.stepActionsEnd}>
          {/* Gold, for the same reason Continue is: it is the pledge, and one act wears
              one colour across every surface that offers it. */}
          <button
            type="button"
            className={`${s.btnPledge} ${BACKING_FILL_PLEDGE}`}
            disabled={!canSubmit || !consentText || submitting || !stripe || !elements || !complete}
            onClick={() => {
              if (!stripe || !elements) return;
              onSubmit(() => stripe.confirmSetup({ elements, redirect: "if_required" }));
            }}
          >
            {submitting ? COPY.paySubmitting : COPY.paySubmit}
          </button>
        </div>
      </div>
    </>
  );
}

export interface PledgePayStepProps {
  speaker: Speaker;
  show: Show;
  beneficiary: NominationBeneficiary | null;
  amountCents: number;
  /** The server's own consent sentence. No panel renders without it. */
  consentText: string | null;
  /** The pledge row's expiry, or null. Never a client-side guess (S23). */
  expiresAt: string | null;
  preparing: boolean;
  /**
   * Is an intent actually prepared?
   *
   * A6. The terms warning below asks "is the FORM here with nothing to affirm",
   * and `consentText === null` alone cannot answer it: a REFUSAL has no consent
   * sentence either, and its notice is in the payment slot, so every refusal also
   * rendered "We could not load the terms for this pledge." on top of the
   * server's own explanation. Two different claims, stacked, neither making sense
   * beside the other.
   */
  prepared?: boolean;
  /** A refusal to state: the kill-switch sentence, a declined card, a lost race. */
  error: string | null;
  /**
   * The mounted `<Elements>` provider and the payment form inside it, composed by
   * the FLOW. It lives there rather than here because re-rendering this step must
   * never remount the provider: that strands a live PaymentElement and Stripe then
   * refuses the confirm with "elements should have a mounted Payment Element".
   */
  paymentSlot?: ReactNode;
}

export function PledgePayStep({
  speaker,
  show,
  beneficiary,
  amountCents,
  consentText,
  expiresAt,
  preparing,
  prepared = false,
  error,
  paymentSlot,
}: PledgePayStepProps) {
  const amount = pledgeAmountState(amountCents);

  /*
   * A1. THE PREPARE IS IN FLIGHT: no SetupIntent, no consent sentence, no form.
   * Everything below describes a card form that does not exist yet, so the wait
   * takes the card rather than sitting as a grey line beneath it. It is the same
   * panel the verification step hands over from, so a fan who came through the
   * OTP sees one continuous moment rather than two different ones.
   */
  if (preparing) {
    return (
      <div className={s.stepWrap}>
        <PairChip speaker={speaker} show={show} />
        <div className={s.stepCardPledge}>
          <PledgeRegistering speaker={speaker} show={show} />
        </div>
      </div>
    );
  }

  return (
    <div className={s.stepWrap}>
      <PairChip speaker={speaker} show={show} />
      <div className={s.stepCardPledge}>
        <h2 className={s.stepTitlePledge}>{COPY.payTitle}</h2>
        <p className={`${s.stepSub} ${s.stepSubLead}`}>
          {/*
           * THE COMPARE SCREEN, so every figure here uses the CONSENT's money
           * formatter rather than the display one. The hashed sentence sits a few
           * pixels below inside the terms panel and composes its amounts that way;
           * two formatters made one figure read "$25" here and "$25.00" there, which
           * is the drift the shared formatter exists to prevent.
           *
           * With no beneficiary the sentence changes SHAPE rather than interpolating
           * a fallback: splicing "This nomination is not accepting pledges yet." into
           * "earmarked for ..." put a refusal sentence inside a money line.
           */}
          {beneficiary
            ? LINES.payLead(
                formatConsentMoney(amount.amountCents),
                formatConsentMoney(amount.earmarkCents),
                beneficiary.organization.name
              )
            : LINES.payLeadNoBeneficiary(formatConsentMoney(amount.amountCents))}
        </p>

        {beneficiary ? (
          <PledgeBeneficiaryCard
            beneficiary={beneficiary}
            earmarkCents={amount.valid ? amount.earmarkCents : undefined}
          />
        ) : null}

        {/*
         * The exact day, once the row carries it, through the consent's own UTC formatter
         * so this line and the hashed sentence agree (S23).
         *
         * The "Charged once," prefix is gone here too (P6 items 20/25/28), so the modal and
         * the pay step state the condition in the same words. What survives the trim is the
         * DATE, because it is the row's own and the fan is one control away from
         * authorizing a charge against it; with no row date this renders the exact sentence
         * the pledge step shows. `COPY.nothingChargedToday` used to sit underneath and
         * restated half of the line above it.
         */}
        <p className={s.pledgeNote}>{pledgeChargeSentence(expiresAt)}</p>

        {error ? (
          <PledgeNotice body={error} tone="error" testId="pledge-error" />
        ) : null}

        {/*
         * A prepared intent with no consent sentence is the one case where the
         * form would render over nothing to affirm, so it is stated rather than
         * left as a disabled button with no explanation.
         */}
        {paymentSlot && prepared && consentText === null && !error ? (
          <PledgeNotice body={COPY.payConsentMissing} tone="warn" testId="pledge-no-consent" />
        ) : null}

        {paymentSlot}
      </div>
    </div>
  );
}
