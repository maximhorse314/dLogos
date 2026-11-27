import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, Info, Sparkles } from "lucide-react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { Input } from "@/components/ui/input";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import type { PledgeContract, PreparedPledgeIntent } from "@/interfaces/pledge";
import { usePodcastPledgeStats } from "@/hooks/usePodcastPledgeStats";
import { usePodcastPledge } from "@/hooks/usePodcastPledge";
import { useRecentPledges } from "@/hooks/useRecentPledges";
import {
  PLEDGE_MAX_AMOUNT_CENTS,
  PLEDGE_MIN_AMOUNT_CENTS,
  calculateSplitAmountsFromPercentages,
  computePledgeEarmarkCents,
  estimatePledgeFeeCents,
  formatCents,
  formatConsentDate,
  formatConsentMoney,
  getPledgeExpiryWindowLabel,
} from "@/lib/pledging/shared";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_CONSENT_CLAUSES,
  PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE,
} from "@/lib/pledging/copy";
import {
  NO_BENEFICIARY_MESSAGE,
  useNominationBeneficiary,
} from "@/components/podcast/pledging/useNominationBeneficiary";
import { organizationLogoUrl } from "@/lib/pledging/organizationLogo";
import { cn } from "@/utils/utils";

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);

/**
 * Vocabulary rule for this flow: a pledge is "charged only if the episode
 * happens". Never surface "later" on its own — it reads as a scheduled charge
 * rather than one that only fires if the episode ships.
 */

/**
 * Every pledge is conditional. The card is saved now and charged only once the
 * episode is confirmed, so there is nothing for a fan to split and no preset to
 * pick. The server enforces the same pair, so sending anything else is a 400.
 */
const SPLIT_NOW_PERCENT = 0;
const SPLIT_LATER_PERCENT = 100;

/**
 * The nomination's beneficiary, surfaced so parents can draw the money-flow row.
 * The fan does not pick it (D4), so this is what the server resolved rather than
 * a selection. `imageUrl` is already PROXIED: `GreenRingAvatar` renders whatever
 * it is given straight into an `img`, and an organization logo is an every.org
 * Cloudinary URL, which is not a trusted CDN.
 */
export interface PledgeOrganizationSelection {
  id: string;
  name: string;
  imageUrl?: string | null;
}

interface PhaseOnePledgeFlowProps {
  podcast: Podcast | null;
  speaker: UserIdentity | null;
  compact?: boolean;
  onConfirmed: (pledge: PledgeContract) => void;
  onSkip: () => void;
  onSubStepChange?: (subStep: number) => void;
  onAmountChange?: (amountCents: number | null) => void;
  onOrganizationChange?: (organization: PledgeOrganizationSelection | null) => void;
}

/**
 * formatCents trims a trailing zero ("$12.5"), which reads broken next to whole
 * dollars. Split amounts land on odd cents often enough (50/50 of $25, custom
 * totals) to warrant padding them.
 */
function formatMoney(cents: number): string {
  return cents % 100 === 0
    ? formatCents(cents)
    : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/**
 * The attempt key is validated as a uuid server-side, so every path here has to
 * produce one. The other client-side uuid call sites fall back to a
 * timestamp-and-random string, which is fine for keys only our own code reads
 * and wrong for this one: it would be refused and the fan would be told their
 * pledge could not be prepared. `randomUUID` needs a secure context, which
 * Stripe requires anyway, so the fallback is for old browsers, not plain HTTP.
 */
function newAttemptKey(): string {
  // Read through a Partial: the lib type declares both members, so an `in`
  // check would narrow the fallback branch to `never` and stop compiling.
  const webCrypto: Partial<Crypto> | undefined =
    typeof crypto === "undefined" ? undefined : crypto;

  if (webCrypto?.randomUUID) {
    return webCrypto.randomUUID();
  }

  const bytes = new Uint8Array(16);
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  // Stamp the version and variant bits so this is a well-formed v4.
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.max(1, Math.floor(diff / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

interface InlinePledgePaymentFormProps {
  preparedIntent: PreparedPledgeIntent;
  onConfirmed: (pledge: PledgeContract) => void;
  onBack: () => void;
  /**
   * Takes the prepared intent, not a locally assembled payload. The server
   * composes and stores the operative consent text, so the client's job is to
   * display it and echo it back, never to compose a second copy that could
   * disagree with the row over a snapshot the fan cannot see.
   */
  recordConsent: (
    intent: Pick<PreparedPledgeIntent, "pledge_id" | "consent_text">
  ) => Promise<boolean>;
  waitForPledgeConfirmation: (pledgeId: string) => Promise<PledgeContract | null>;
  disclaimerContent: ReactNode;
  /** The hook's own error text, which carries the server's sentence verbatim. */
  serverError?: string | null;
}

/**
 * The server writes two halves per failure: a stable `error` code and a `message` written
 * for the fan. usePodcastPledge already puts that message on the thrown Error and in its
 * `error` state, and this component was then overwriting it with a generic that won the
 * `||` -- so the kill-switch sentence and every PledgeRequestError message ("This show is
 * not accepting pledges yet", "That organization is not available...") were unreachable.
 *
 * First non-empty candidate wins, generic last. A failure flag is tracked separately from
 * its text so "something failed" no longer has to be expressed BY storing a generic
 * sentence, which is what caused the masking.
 */
function firstMeaningfulMessage(...candidates: Array<string | null | undefined>): string | null {
  return candidates.find((candidate) => candidate && candidate.trim().length > 0) ?? null;
}

const GENERIC_PREPARE_ERROR = "We couldn't prepare your pledge payment. Please try again.";
const GENERIC_CONSENT_ERROR = "We couldn't save your confirmation. Please try again.";

function InlinePledgePaymentForm({
  preparedIntent,
  onConfirmed,
  onBack,
  recordConsent,
  waitForPledgeConfirmation,
  disclaimerContent,
  serverError,
}: InlinePledgePaymentFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [consentFailed, setConsentFailed] = useState(false);
  const [elementError, setElementError] = useState<string | null>(null);
  const [isPaymentComplete, setIsPaymentComplete] = useState(false);

  const shownPaymentError = firstMeaningfulMessage(
    paymentError,
    consentFailed ? serverError : null,
    elementError,
    consentFailed ? GENERIC_CONSENT_ERROR : null
  );

  const handleSubmit = async () => {
    if (!stripe || !elements) return;

    setIsProcessing(true);
    setPaymentError(null);
    setConsentFailed(false);

    const consentRecorded = await recordConsent(preparedIntent);
    if (!consentRecorded) {
      // recordConsent stores the server's sentence in the hook's error, which arrives as
      // `serverError` on the next render. Flagging the failure rather than writing a
      // generic here is what lets the actionable text (e.g. the consent-mismatch
      // "Those terms do not match your pledge any more") reach the fan.
      setConsentFailed(true);
      setIsProcessing(false);
      return;
    }

    // Always a SetupIntent: a conditional pledge saves the card and captures
    // nothing, so there is no PaymentIntent left to confirm.
    const confirmResult = await stripe.confirmSetup({
      elements,
      redirect: "if_required",
    });

    if (confirmResult.error) {
      setPaymentError(confirmResult.error.message ?? "Payment failed");
      setIsProcessing(false);
      return;
    }

    const confirmedPledge = await waitForPledgeConfirmation(preparedIntent.pledge_id);
    if (!confirmedPledge) {
      setPaymentError("We couldn't confirm your pledge yet. Please try again in a moment.");
      setIsProcessing(false);
      return;
    }

    onConfirmed(confirmedPledge);
    setIsProcessing(false);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <PaymentElement
          options={{ layout: "tabs" }}
          onChange={(event) => {
            setIsPaymentComplete(event.complete);
            const nextError =
              "error" in event && event.error
                ? (event.error as { message?: string }).message ?? null
                : null;
            setElementError(nextError);
          }}
        />

        <div className="mt-3 border-t border-white/[0.06] pt-3">
          {disclaimerContent}
        </div>
      </div>

      {shownPaymentError && (
        <div className="text-center text-xs text-red-400">{shownPaymentError}</div>
      )}

      <div className="flex flex-col items-center gap-2">
        <ButtonAtom
          variant="primary"
          onClick={handleSubmit}
          className="w-full"
          disabled={isProcessing || !stripe || !isPaymentComplete}
        >
          {isProcessing ? "Processing..." : "Confirm pledge"}
        </ButtonAtom>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-xs text-white/30 transition-colors hover:text-white/50"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Back
        </button>
      </div>
    </div>
  );
}

/**
 * The mechanism, in one disclosure, rendered from the shared copy source. The
 * sentences are NOT written here: consent text, the terms page and (P3) the
 * receipt emails render the same list, and a second copy of them is how a
 * tooltip ends up promising something the legal text does not.
 */
function HowPledgingWorks({ className }: { className?: string }) {
  return (
    <Accordion type="single" collapsible className={cn("px-0", className)}>
      <AccordionItem value="how-pledging-works" className="border-0">
        <AccordionTrigger className="items-center py-2 text-left text-[12px] font-medium leading-relaxed text-white/60 hover:text-white/80 hover:no-underline">
          <span className="pr-3">How pledging works</span>
        </AccordionTrigger>
        <AccordionContent className="text-[11px] leading-relaxed text-white/45">
          <ul data-testid="how-pledging-works" className="space-y-1.5">
            {HOW_PLEDGING_WORKS.map((point) => (
              <li key={point} className="flex gap-2">
                <span aria-hidden="true" className="text-white/25">
                  •
                </span>
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export function PhaseOnePledgeFlow({
  podcast,
  speaker,
  compact = false,
  onConfirmed,
  onSkip,
  onSubStepChange,
  onAmountChange,
  onOrganizationChange,
}: PhaseOnePledgeFlowProps) {
  const [subStep, setSubStep] = useState(0);
  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [isCustomAmount, setIsCustomAmount] = useState(false);
  const [customAmountInput, setCustomAmountInput] = useState("");
  /**
   * O3. Default on, so a fan who never touches it is public, which is what the
   * surfaces already assume. It rides in the prepare payload rather than being
   * asked after the fact, so the consent snapshot records the state the fan
   * actually agreed to.
   */
  const [isPublic, setIsPublic] = useState(true);
  const [preparedIntent, setPreparedIntent] = useState<PreparedPledgeIntent | null>(null);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [confirmedPledge, setConfirmedPledge] = useState<PledgeContract | null>(null);

  const beneficiaryState = useNominationBeneficiary({
    podcastId: podcast?.id,
    nomineeProfileId: speaker?.id,
    nomineeXHandle: speaker?.x_handle,
  });
  const beneficiary = beneficiaryState.status === "ready" ? beneficiaryState.beneficiary : null;
  const organization = beneficiary?.organization ?? null;
  const { preparePledgeIntent, recordConsent, waitForPledgeConfirmation, isPreparing, error: pledgeError } = usePodcastPledge(
    podcast?.id ?? ""
  );
  // The server's own sentence first (kill-switch, pledge_not_enabled_for_podcast,
  // nominee_not_found, organization_unavailable, ...), the generic only if nothing else
  // has anything to say.
  const shownPrepareError = firstMeaningfulMessage(
    prepareError,
    pledgeError,
    prepareFailed ? GENERIC_PREPARE_ERROR : null
  );

  const { pledges: recentPledges, totals } = useRecentPledges(3);
  /**
   * F15. THE PROFILE ID IS SENT NOW, and it is what makes this total the nominee's (S9).
   *
   * With a handle alone, an X-less nominee sent no identifier at all: `pledge-stats.ts` zero-guards an
   * UNRESOLVABLE identifier but not a MISSING one, so both RPC params went NULL and the function's
   * `ELSE TRUE` returned the WHOLE SHOW's total, displayed as that guest's. Every nominee has a profile
   * id and only some have a handle, so this is the identifier that always resolves.
   *
   * One edit in a file Track C does not own, declared: the hook gained the optional parameter in the
   * TanStack conversion precisely so this call site could be corrected without either track editing the
   * other's file.
   */
  const { stats } = usePodcastPledgeStats(
    podcast?.id,
    speaker?.x_handle ?? undefined,
    speaker?.id ?? undefined
  );

  /**
   * Presets come from page_config, which nothing bounds-checks on the way in. An
   * out-of-range preset rendered a button whose amount the server refuses, and
   * because the bounds hint only appears in the custom-amount branch the fan got a
   * disabled Continue with nothing explaining it. Filtered here, so the button
   * simply never exists.
   */
  const availableAmounts = useMemo(
    () =>
      (podcast?.page_config?.pledge_amounts ?? [500, 1000, 2500, 5000, 10000, 25000]).filter(
        (amount) => amount >= PLEDGE_MIN_AMOUNT_CENTS && amount <= PLEDGE_MAX_AMOUNT_CENTS
      ),
    [podcast]
  );
  const splitAmounts = calculateSplitAmountsFromPercentages(
    selectedAmount ?? 0,
    SPLIT_NOW_PERCENT,
    SPLIT_LATER_PERCENT
  );
  const feeCents = estimatePledgeFeeCents(selectedAmount ?? 0);
  /**
   * D3, through the one helper that computes it. Inlining `total - fee` here
   * meant two implementations of the figure the consent text authorizes and the
   * DB CHECK enforces.
   *
   * Guarded rather than called bare: the helper THROWS when the fee exceeds the
   * total, which is right for a write path and wrong on every keystroke of the
   * custom-amount field, where a transient 25c against the 50c fee floor would
   * crash the flow. Below the floor there is no earmark to name, and the rows
   * that render it are reachable only with a valid amount.
   */
  const earmarkCents =
    selectedAmount && selectedAmount >= feeCents
      ? computePledgeEarmarkCents(selectedAmount, feeCents)
      : 0;
  const isFirstBacker = stats.unique_backers === 0;
  /**
   * The deadline comes from the SERVER's pledge row or is not named.
   *
   * There was a client-side fallback here (now plus 90 days) and the amount step
   * printed it as the date the charge depends on. It is a guess: the row's expiry
   * is set server-side, and a fan on the amount step was reading a date that
   * could differ from the one their consent would state. The window is the true
   * thing to say before a pledge exists, and the exact day once it does.
   */
  const serverExpiresAt = preparedIntent?.expires_at ?? null;
  /**
   * Consent v2. The client does NOT compose this. The server composes and stores
   * the operative sentence and returns it on the prepared intent, so the flow's
   * whole job is to display that string and echo it back.
   *
   * There was a local recompose here as a fallback, fed the same facts. It is gone
   * on purpose. Two composers is how a fan reads one sentence and affirms another:
   * a live organization name against its frozen snapshot, or a client-side date
   * against the row's (Track B's own timezone finding). If the server sends no
   * sentence there is nothing this component could truthfully put in its place, so
   * the terms disclosure does not render rather than showing an approximation of a
   * legal artifact.
   */
  const consentText = preparedIntent?.consent_text ?? null;

  // The pledge is conditional in full, so there is one number to name.
  const conditionalCents = splitAmounts.sendLaterAmount;
  /**
   * The consent text states the expiry as a UTC day, and this label sits on the
   * same step. Rendered through formatDate (the reader's timezone) a fan west of
   * UTC reads one date here and a different one in the terms they affirm, for the
   * same fact. formatConsentDate is the consent's own formatter, so the two
   * surfaces cannot disagree.
   *
   * Display-only dates elsewhere stay on formatDate: this one is not decoration,
   * it is the deadline the authorization turns on.
   */
  /**
   * Formatted with the consent's own formatter (UTC), not the reader's timezone.
   * The consent text states this same deadline as a UTC day and sits on the same
   * step, so a fan west of UTC would otherwise read two different dates for one
   * fact, one of which is the one they affirm.
   */
  const expiryPhrase = serverExpiresAt
    ? `by ${formatConsentDate(serverExpiresAt)}`
    : `within the ${getPledgeExpiryWindowLabel()}`;
  const continueLabel = selectedAmount
    ? `Continue with ${formatMoney(conditionalCents)} pledge`
    : "Continue";

  const isAmountValid =
    !!selectedAmount &&
    selectedAmount >= PLEDGE_MIN_AMOUNT_CENTS &&
    selectedAmount <= PLEDGE_MAX_AMOUNT_CENTS;

  const handleCustomAmountChange = (value: string) => {
    setCustomAmountInput(value);
    const dollars = Number.parseFloat(value);
    setSelectedAmount(
      Number.isFinite(dollars) && dollars > 0 ? Math.round(dollars * 100) : null
    );
  };

  const sectionClassName = compact ? "px-5 pb-6" : "";
  const titleClassName = compact ? "text-[15px]" : "text-base";
  const subtitleClassName = compact ? "text-[13px]" : "text-sm";
  const showInlineStepHeader = !compact;

  useEffect(() => {
    onSubStepChange?.(subStep);
  }, [onSubStepChange, subStep]);

  useEffect(() => {
    onAmountChange?.(selectedAmount);
  }, [onAmountChange, selectedAmount]);

  // Surface the beneficiary so the modal can draw the guest → podcast → org
  // money-flow row. Depend on the primitive fields, not the organization
  // object, so a refetch doesn't re-fire this.
  const organizationId = organization?.id;
  const organizationName = organization?.name;
  const organizationLogo = organizationLogoUrl(organization?.image_url);
  useEffect(() => {
    onOrganizationChange?.(
      organizationId && organizationName
        ? { id: organizationId, name: organizationName, imageUrl: organizationLogo }
        : null
    );
  }, [onOrganizationChange, organizationId, organizationName, organizationLogo]);


  // Pin callback in a ref so its identity changes (driven by auth context /
  // SWR mutation hooks) never re-trigger the prepare effect below. Re-running
  // that effect unmounts <Elements>, which strands the live PaymentElement and
  // causes stripe.confirmPayment() to fail with "elements should have a
  // mounted Payment Element".
  const preparePledgeIntentRef = useRef(preparePledgeIntent);
  useEffect(() => {
    preparePledgeIntentRef.current = preparePledgeIntent;
  }, [preparePledgeIntent]);

  const podcastId = podcast?.id;
  const speakerXHandle = speaker?.x_handle;
  const beneficiaryAssignmentId = beneficiary?.assignment_id;

  /**
   * Idempotency key for one checkout attempt. The server reserves an attempt
   * row on it and hands back the SetupIntent it already made if we ask twice,
   * so a retry of the same submission MUST reuse the key while a changed amount
   * or beneficiary must mint a new one. Keyed on the values that define the
   * attempt rather than minted per render, so stepping back to edit and
   * returning unchanged reuses the reservation instead of stranding it.
   *
   * A ref, not state: the key is never rendered, and setting state here would
   * re-run the prepare effect that reads it.
   */
  const attemptKeyRef = useRef<{ identity: string; key: string } | null>(null);
  const resolveAttemptKey = (identity: string): string => {
    if (attemptKeyRef.current?.identity !== identity) {
      attemptKeyRef.current = { identity, key: newAttemptKey() };
    }
    return attemptKeyRef.current.key;
  };

  useEffect(() => {
    let cancelled = false;

    if (
      subStep !== 2 ||
      !podcastId ||
      !selectedAmount ||
      !organizationId
    ) {
      return () => {
        cancelled = true;
      };
    }

    setPrepareError(null);
    setPrepareFailed(false);
    setPreparedIntent(null);
    setConfirmedPledge(null);

    const guestHandle = speakerXHandle?.replace(/^@/, "") || undefined;

    // `attempt_key` is required by the pledge route and is now declared on the
    // hook's payload type, so dropping it here is a compile error. The wire
    // contract is additionally pinned by a test that reads the real fetch body
    // — see __tests__/PhaseOnePledgeFlow.conditional.test.tsx.
    // No `recipient_organization_id`: D4 took it off the wire entirely, because
    // the beneficiary belongs to the nomination and is resolved server-side. The
    // assignment still shapes the ATTEMPT below, since a changed assignment is
    // changed terms, but nothing the client sends can steer where money goes.
    //
    // Note it typechecked while it was still here: excess-property checking does
    // not apply to a variable, only to a direct object literal argument, so a
    // stale field on this payload rides to the wire silently.
    const preparePayload = {
      total_amount_cents: selectedAmount,
      split_now_percent: SPLIT_NOW_PERCENT,
      split_later_percent: SPLIT_LATER_PERCENT,
      x_handle: guestHandle,
      is_public: isPublic,
      // The toggle and the assignment both change what the fan is authorizing,
      // so each has to mint a new attempt rather than reusing a reservation made
      // under different terms.
      attempt_key: resolveAttemptKey(
        [
          podcastId,
          selectedAmount,
          organizationId,
          beneficiaryAssignmentId ?? "",
          isPublic ? "public" : "private",
          guestHandle ?? "",
        ].join("::")
      ),
    };

    preparePledgeIntentRef.current(preparePayload)
      .then((intent) => {
        if (cancelled) return;

        if (!intent) {
          // The hook has already stored the server's sentence; only the FACT of the
          // failure is recorded here, so nothing overwrites it.
          setPrepareFailed(true);
          return;
        }

        setPreparedIntent(intent);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        // There was NO catch here at all: a rejecting prepare call produced an unhandled
        // rejection and no error UI whatsoever. The hook swallows its own failures today,
        // so this only fires if that changes -- which is exactly when a silent screen
        // would be hardest to diagnose.
        setPrepareFailed(true);
        setPrepareError(err instanceof Error ? err.message : null);
      });

    return () => {
      cancelled = true;
    };
    // Depend only on stable primitives. `preparePledgeIntent` is accessed via
    // the ref above so its identity changes don't re-run the effect, and
    // resolveAttemptKey reads a ref rather than reactive state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    podcastId,
    selectedAmount,
    organizationId,
    beneficiaryAssignmentId,
    isPublic,
    speakerXHandle,
    subStep,
  ]);

  if (!podcast || !speaker) {
    return null;
  }

  return (
    <>
      {subStep === 0 && (
        <div className={cn(sectionClassName, "animate-in fade-in slide-in-from-bottom-2 duration-200")}>
          {showInlineStepHeader && (
            <>
              <h4 className={cn("text-white font-bold mb-1", titleClassName)}>
                Where your pledge goes
              </h4>
              {/*
                Gated on the beneficiary: this sentence ASSERTS one exists, so it
                cannot sit above the box explaining that none does.
              */}
              {organization && (
                <p className={cn("text-white/40 leading-relaxed", subtitleClassName)}>
                  This nomination has one beneficiary. It is set before pledging opens and
                  stays fixed once a confirmed pledge exists.
                </p>
              )}
            </>
          )}

          <div className={cn(showInlineStepHeader ? "mt-3" : "mt-0")}>
            {beneficiaryState.status === "loading" && (
              <div
                data-testid="beneficiary-loading"
                className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-5 text-center text-sm text-white/45"
              >
                Loading the beneficiary...
              </div>
            )}

            {beneficiaryState.status === "unconfigured" && (
              <div
                data-testid="beneficiary-unavailable"
                className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] px-4 py-4 text-sm leading-relaxed text-amber-200/85"
              >
                {beneficiaryState.message}
                <span className="mt-1 block text-[11px] text-white/40">
                  Voting, comments and topics are unaffected. You can keep going without
                  pledging.
                </span>
              </div>
            )}

            {/*
              A failed request is not a fact about the nomination. This branch
              says what happened to US and offers the read again, rather than
              telling a fan on a dropped connection that someone else's campaign
              is closed to pledges.
            */}
            {beneficiaryState.status === "unreachable" && (
              <div
                data-testid="beneficiary-unreachable"
                className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-4 text-sm leading-relaxed text-white/60"
              >
                {beneficiaryState.message}
                <button
                  type="button"
                  onClick={beneficiaryState.retry}
                  className="mt-2 block text-[11px] font-medium text-[#b8a5ff] transition-colors hover:text-white"
                >
                  Try again
                </button>
              </div>
            )}

            {organization && (
              <div
                data-testid="beneficiary-card"
                className="flex items-start gap-3 rounded-xl border-[1.5px] border-[#826BFF] bg-[rgba(130,107,255,0.10)] p-3 text-left"
              >
                {organizationLogo ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={organizationLogo}
                    alt={organization.name}
                    className="mt-0.5 h-9 w-9 flex-shrink-0 rounded-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/5 text-dld-goldInk">
                    <Sparkles className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-semibold text-white">{organization.name}</span>
                    <Badge
                      variant="outline"
                      className="border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-white/55"
                    >
                      {/*
                        An admin's choice must never be described as the host's. The
                        role is the only thing that licenses the second wording.
                      */}
                      {beneficiary?.set_by_role === "podcaster"
                        ? "Chosen by the show"
                        : "Chosen for this nomination"}
                    </Badge>
                  </div>
                  {organization.display_description && (
                    <p className="mt-1 text-xs leading-relaxed text-white/40">
                      {organization.display_description}
                    </p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/30">
                    {organization.ein && <span>EIN {organization.ein}</span>}
                    {organization.ein && organization.website_url && (
                      <span className="text-white/20">•</span>
                    )}
                    {organization.website_url && (
                      <a
                        href={organization.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#b8a5ff] transition-colors hover:text-white"
                      >
                        Website
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <HowPledgingWorks className="mt-3" />

          <div className="mt-4 flex flex-col items-center gap-2">
            <ButtonAtom
              variant="primary"
              onClick={() => organization && setSubStep(1)}
              className="w-full"
              disabled={!organization}
            >
              Choose your amount
            </ButtonAtom>
            <button
              type="button"
              onClick={onSkip}
              className="text-xs text-white/30 transition-colors hover:text-white/50"
            >
              Continue without pledging
            </button>
          </div>
        </div>
      )}

      {subStep === 1 && (
        <div className={cn(sectionClassName, "animate-in fade-in slide-in-from-bottom-2 duration-200")}>
          {showInlineStepHeader && (
            <>
              <h4 className={cn("text-white font-bold mb-1", titleClassName)}>
                You are pledging to support {organization?.name ?? "this nomination"}
              </h4>
              <p className={cn("text-white/40 mb-4 leading-relaxed", subtitleClassName)}>
                Capital pledges show the strongest support for this conversation
              </p>
            </>
          )}

          {/* The beneficiary stays visible while picking an amount, with no way
              to change it: it belongs to the nomination, not to this pledge. */}
          <div className="mb-3.5 flex items-center gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2">
            {organizationLogo ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={organizationLogo}
                alt={organization?.name ?? ""}
                className="h-6 w-6 flex-shrink-0 rounded-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-white/5 text-dld-goldInk">
                <Sparkles className="h-3 w-3" />
              </div>
            )}
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-white/70">
              {organization?.name ?? NO_BENEFICIARY_MESSAGE}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3.5">
            {availableAmounts.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => {
                  setSelectedAmount(amount);
                  setIsCustomAmount(false);
                  setCustomAmountInput("");
                }}
                className={cn(
                  "rounded-xl border-[1.5px] py-2.5 text-center transition-all",
                  !isCustomAmount && selectedAmount === amount
                    ? "border-[#826BFF] bg-[rgba(130,107,255,0.18)]"
                    : "border-white/[0.06] bg-white/[0.03] hover:border-white/[0.12]"
                )}
              >
                <div className="text-lg font-extrabold text-white">{formatCents(amount)}</div>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setIsCustomAmount(true);
                setSelectedAmount(null);
                setCustomAmountInput("");
              }}
              className={cn(
                "rounded-xl border-[1.5px] py-2.5 text-center text-sm font-semibold transition-all",
                isCustomAmount
                  ? "border-[#826BFF] bg-[rgba(130,107,255,0.18)] text-white"
                  : "border-white/[0.06] bg-white/[0.03] text-white/70 hover:border-white/[0.12]"
              )}
            >
              Custom
            </button>
          </div>

          {isCustomAmount && (
            <div className="mb-3.5">
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-white/40">
                  $
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={PLEDGE_MIN_AMOUNT_CENTS / 100}
                  max={PLEDGE_MAX_AMOUNT_CENTS / 100}
                  value={customAmountInput}
                  onChange={(event) => handleCustomAmountChange(event.target.value)}
                  placeholder="Enter an amount"
                  className="border-white/10 bg-white/[0.03] pl-7 text-white"
                />
              </div>
              {!!selectedAmount && !isAmountValid && (
                <p className="mt-1.5 text-[11px] text-amber-300/80">
                  Enter between {formatMoney(PLEDGE_MIN_AMOUNT_CENTS)} and{" "}
                  {formatMoney(PLEDGE_MAX_AMOUNT_CENTS)}.
                </p>
              )}
            </div>
          )}

          {isAmountValid && (
            <div className="mb-3.5 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3.5">
              <div className="text-xs font-semibold uppercase tracking-wide text-white/35">
                Your {formatMoney(selectedAmount!)} support
              </div>

              <div className="mt-2.5">
                <div className="text-sm font-bold text-white">
                  {formatMoney(conditionalCents)} Pledge if it happens
                </div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-white/45">
                  Charged only if the episode happens {expiryPhrase}. Nothing is charged
                  today.
                </div>
              </div>

              {/* Both figures exact, for this amount. A rate would be wrong below
                  $10, where the 50c floor is what actually applies. */}
              <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-2.5 text-[11px]">
                <div className="flex justify-between gap-4">
                  <span className="text-white/40">
                    Earmarked for {organization?.name ?? "the beneficiary"}
                  </span>
                  <span className="font-semibold text-white/75">{formatMoney(earmarkCents)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-white/40">dLogos platform fee</span>
                  <span className="font-semibold text-white/75">{formatMoney(feeCents)}</span>
                </div>
              </div>
            </div>
          )}

          {/* O3. Asked before the pledge is prepared, so the state the fan chose
              is the state the consent snapshot records. */}
          <div className="mb-3.5 rounded-xl border border-white/[0.05] bg-white/[0.02] px-3 py-2.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(event) => setIsPublic(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 accent-[#826BFF]"
              />
              <span className="text-xs font-medium text-white/70">Show my name publicly</span>
            </label>
            <p className="mt-1.5 pl-6 text-[11px] leading-relaxed text-white/35">
              {PLEDGE_CONSENT_CLAUSES.identity(isPublic, organization?.name ?? "the beneficiary")}
            </p>
          </div>

          <div className="mb-3.5 rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5 px-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-white/30">
              Recent pledges across dLogos
            </div>
            {recentPledges.map((pledge, index) => (
              <div
                key={`${pledge.display_name}-${index}`}
                className={cn(
                  "flex items-center gap-2 py-1.5",
                  index < recentPledges.length - 1 && "border-b border-white/[0.04]"
                )}
              >
                <HexagonVoterAvatar initials={pledge.initials} alt={pledge.display_name} size="xs" />
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-medium text-white/60">{pledge.display_name}</span>
                  <span className="text-[10px] text-white/25"> · {timeAgo(pledge.created_at)}</span>
                </div>
                <span className="text-[11px] font-bold text-emerald-400">{formatCents(pledge.amount_cents)}</span>
              </div>
            ))}
            <div className="mt-2 flex justify-between border-t border-white/[0.04] pt-1.5">
              <span className="text-[10px] text-white/30">{totals.total_fans} fans have pledged</span>
              <span className="text-[11px] font-bold text-dld-goldInk">{formatCents(totals.total_amount_cents)} total</span>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2">
            {/*
              Gated on the beneficiary too, not just the amount. The prepare
              effect refuses to run without an organization, so an amount-only
              gate could land the fan on a review card with no payment element,
              no spinner and no error: a dead end with nothing to explain it.
            */}
            <ButtonAtom
              variant="primary"
              onClick={() => isAmountValid && organization && setSubStep(2)}
              className="w-full"
              disabled={!isAmountValid || !organization}
            >
              {continueLabel}
            </ButtonAtom>
            <button
              type="button"
              onClick={onSkip}
              className="text-xs text-white/30 transition-colors hover:text-white/50"
            >
              Continue without pledging
            </button>
          </div>
        </div>
      )}

      {subStep === 2 && (
        <div className={cn(sectionClassName, "animate-in fade-in slide-in-from-bottom-2 duration-200")}>
          <div className="mb-4 rounded-2xl border border-[rgba(255,204,95,0.15)] bg-gradient-to-br from-[rgba(148,120,69,0.12)] to-[rgba(255,204,95,0.05)] p-[18px]">
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-xs text-white/50">Total</span>
              <span className="text-[28px] font-black text-dld-goldInk">
                {selectedAmount ? formatMoney(selectedAmount) : "$0"}
              </span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-white/40">Charged today</span>
                <span className="font-semibold text-white/75">Nothing</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/40">Charged if it happens</span>
                <span className="font-semibold text-white/75">{formatMoney(splitAmounts.sendLaterAmount)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="flex items-center gap-1.5 text-white/40">
                  dLogos platform fee
                  <TooltipProvider delayDuration={150}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label="About the dLogos platform fee"
                          className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-white/30 transition-colors hover:text-white/70 focus-visible:text-white/70 focus-visible:outline-none"
                        >
                          <Info className="h-3 w-3" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent
                        side="top"
                        sideOffset={6}
                        className="max-w-[240px] border border-white/10 bg-[#0e0b16] px-3 py-2 text-left text-[11px] leading-relaxed text-white/75 shadow-xl"
                      >
                        <div className="mb-0.5 font-semibold text-white">About the dLogos platform fee</div>
                        {/*
                          The figure, never a rate. The fee is the greater of 50c
                          and a share of the total, so on a small pledge a flat
                          "5%" understates what is actually retained.
                        */}
                        {/*
                          formatConsentMoney, not formatMoney: the same clause is
                          rendered again a few pixels below inside the hashed
                          consent text, which composes it that way. Two formatters
                          made one sentence read "retain $5" here and "retain
                          $5.00" there.
                        */}
                        <p>{PLEDGE_CONSENT_CLAUSES.fee(formatConsentMoney(feeCents))}</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </span>
                <span className="text-right font-semibold text-white/75">{formatMoney(feeCents)}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/40">Earmarked for the beneficiary</span>
                <span className="text-right font-semibold text-white/75">
                  {formatMoney(earmarkCents)}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-t border-white/[0.06] pt-2">
                <span className="text-white/40">Released to</span>
                <span className="text-right font-semibold text-white/75">
                  {organization?.name ?? NO_BENEFICIARY_MESSAGE}
                </span>
              </div>
            </div>
          </div>

          <div className="mb-4 rounded-xl border border-[rgba(130,107,255,0.1)] bg-[rgba(130,107,255,0.06)] p-3">
            <div className="text-xs font-semibold text-[#b8a5ff]">
              {isFirstBacker ? "You are the first backer" : `You are joining ${stats.unique_backers} other fans`}
            </div>
            <div className="mt-1 text-[11px] text-white/35">
              {isFirstBacker
                ? "Your pledge is the first capital behind making this conversation happen."
                : `Together you have pledged ${formatMoney(stats.total_amount_cents)} toward making this conversation happen.`}
            </div>
          </div>

          {isPreparing && (
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-5 text-center text-sm text-white/45">
              Preparing secure payment...
            </div>
          )}

          {shownPrepareError && (
            <div className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
              {shownPrepareError}
            </div>
          )}

          {preparedIntent && (
            <div className="space-y-4">
              <Elements
                stripe={stripePromise}
                options={{
                  clientSecret: preparedIntent.client_secret,
                  appearance: {
                    theme: "night",
                    variables: {
                      colorPrimary: "#826BFF",
                      colorBackground: "#0e0b16",
                      colorText: "#ffffff",
                      colorDanger: "#f87171",
                    },
                  },
                }}
              >
                <InlinePledgePaymentForm
                  preparedIntent={preparedIntent}
                  onConfirmed={(pledge) => {
                    setConfirmedPledge(pledge);
                    setSubStep(3);
                  }}
                  onBack={() => setSubStep(1)}
                  recordConsent={recordConsent}
                  serverError={pledgeError}
                waitForPledgeConfirmation={waitForPledgeConfirmation}
                disclaimerContent={
                  <div className="space-y-3">
                    {/*
                      EXACTLY ONE statement of each operative fact on this step.
                      It previously carried three: `consentText` already contains
                      the charge trigger, the revocation right AND the agency
                      statement, and this block restated the first two in drifted
                      wording ("nothing is captured" for "no amount is held",
                      losing "one time") while printing agency and revocation a
                      second time. A fan reading two versions of the same term has
                      to decide which one binds, and the drifted one is never the
                      one that is hashed.
                      So the consent text is the single source here, and the loose
                      agency panel that used to sit above it is gone: the fact is
                      stated openly on step 0 (HOW_PLEDGING_WORKS) and at the point
                      of consent inside the hashed text. Everything else on this
                      step is a fact the consent does not carry (the processor).
                    */}
                    {consentText && (
                      <Accordion type="single" collapsible className="px-0">
                        <AccordionItem value="pledge-details" className="border-0">
                          <AccordionTrigger className="items-center py-3 text-left text-[12px] font-medium leading-relaxed text-white/60 hover:text-white/80 hover:no-underline">
                            <span className="pr-3">View pledge terms and conditions</span>
                          </AccordionTrigger>
                          <AccordionContent className="text-[11px] leading-relaxed text-white/35">
                            <div className="space-y-2">
                              {/*
                                The tax statement (O4's phase-1 posture) belongs to
                                the consent PREIMAGE, so it arrives inside this same
                                string rather than as a second paragraph here. That
                                is the point: the sentence a fan reads about tax is
                                the one that is hashed, not a UI-only aside.
                              */}
                              {/*
                                whitespace-pre-line: the consent text is line-broken
                                with real \n's since the P5 readability pass (a lead
                                line + headed bullet groups). Without this class HTML
                                collapses it back into the wall of prose the pass
                                exists to remove.
                              */}
                              <p data-testid="consent-text" className="whitespace-pre-line">{consentText}</p>
                              <p>Payments are processed by Stripe.</p>
                            </div>
                          </AccordionContent>
                        </AccordionItem>
                      </Accordion>
                    )}
                  </div>
                }
              />
            </Elements>
            </div>
          )}
        </div>
      )}

      {subStep === 3 && confirmedPledge && (
        <div className={cn(sectionClassName, "animate-in fade-in slide-in-from-bottom-2 duration-200")}>
          <div className="flex flex-col items-center text-center pt-2">
            {/* Big ring checkmark */}
            <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full border-2 border-emerald-400/60 text-emerald-300">
              <Check className="h-7 w-7" strokeWidth={2.5} />
            </div>

            <h3 className="text-2xl font-bold leading-tight text-white">
              You&apos;re backing this conversation
            </h3>

            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/55">
              Your {formatMoney(confirmedPledge.total_amount_cents)} pledge is saved.
              {/*
                P5-R7. `expires_at` is `string | null` on the contract now, so the deadline clause is
                dropped rather than composed from a synthesized date. One edit in a file Track C does
                not own, made because the type change requires it and Track A's takeover replaces
                this component.
              */}
              {confirmedPledge.send_later_amount_cents > 0 && confirmedPledge.expires_at
                ? ` ${formatMoney(confirmedPledge.send_later_amount_cents)} is charged only if the episode is published by ${formatConsentDate(confirmedPledge.expires_at)}.`
                : ` ${PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE}`}
            </p>
          </div>

          {(organization || confirmedPledge.recipient_organization_name) && (
            <div className="mt-6 flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-4">
              {organizationLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={organizationLogo}
                  alt={organization?.name ?? ""}
                  className="h-10 w-10 flex-shrink-0 rounded-full object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-white/5 text-dld-goldInk">
                  <Sparkles className="h-5 w-5" />
                </div>
              )}
              <div className="flex-1">
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-400/80">
                  Beneficiary
                </div>
                <div className="mt-1.5 text-base font-semibold text-white">
                  {organization?.name ?? confirmedPledge.recipient_organization_name}
                </div>
                {organization?.display_description && (
                  <div className="mt-1 text-xs text-white/40">
                    {organization.display_description}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="mt-6">
            <ButtonAtom
              variant="primary"
              onClick={() => onConfirmed(confirmedPledge)}
              className="w-full"
            >
              Continue to rally →
            </ButtonAtom>
          </div>
        </div>
      )}

    </>
  );
}
