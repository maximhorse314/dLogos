"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useNextStepPrefetch } from "@/app/_shared/primitives/nextStepPrefetch";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import s from "../nominate.module.css";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { PledgeAmountStep, PledgeNotice } from "./PledgeSteps";
import { PledgeCardForm, PledgeCelebration, preloadPledgeCelebration } from "./pledgeLazy";
import type { PledgePay } from "./PledgeCardFields";
import { noteFlowWrite } from "./flowExit";
import { usePledgeCommit } from "../hooks/usePledgeCommit";
import { useBackingVote } from "../hooks/useBackingVote";
import {
  PLEDGE_TAKEOVER_COPY,
  openingPledgeAmountCents,
  pledgeProgressLines,
  type PledgeIdentityFields,
  type PledgePressPhase,
} from "@/lib/nominate/pledgeLogic";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { rememberOnboarding } from "@/app/_shared/onboarding/trigger";
import { writeLocalPledge } from "@/lib/pledging/localPledge";
import { PledgingUiHostProvider, usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { exitHref, flowHref, type FlowUrlState } from "../../_lib/state";
import type { TakeoverStats } from "../../_lib/pledgeReads";
import type { BackingViewer } from "../../_lib/backingViewer";
import type { BeneficiaryRead } from "../../_lib/beneficiary";

/**
 * The pledge step's data: what its facts hole publishes (`pledgeData`, `frames/PledgeFrame.tsx`)
 * and `PledgeForm` hands to this form once it is in. Read per request with the step: the board's
 * totals, the show's own ladder (on `show.pledgeAmounts`), the nomination's beneficiaries.
 */
export interface PledgeData {
  speaker: LiveSpeaker;
  show: LiveShow;
  /** "pledge" = the pledge takeover (or the journey's Pledge); "voted" = the page's own vote continuing here. */
  entryKind: "pledge" | "voted";
  stats: TakeoverStats | null;
  /** The nomination's beneficiaries, read with the step. */
  beneficiary: BeneficiaryRead;
  hostname: string | null;
  /** The URL state the next step is built from. */
  state: FlowUrlState;
  /** Where a confirmed pledge hands over (backingComment, or rally when the rail has none). */
  afterStep: "backingComment" | "rally";
  /** The journey's Pledge (C1): "Skip for now" goes here (Shape) instead of leaving. */
  skipStep?: "comment";
}

interface Props {
  /**
   * The step's data, or null until its facts hole publishes it (`PledgeForm`): the static frame's
   * first paint, built at deploy. Null renders the same card with its data pulsing and its
   * controls pending; the money hooks run on nothing (no beneficiary, no pair, no Stripe), so
   * nothing can be read, written or pressed until the data is in.
   */
  data: PledgeData | null;
  /** The signed-in fan (their viewer part), or null: the signed-out step verifies an email first. */
  viewer: BackingViewer | null;
  /** The viewer part has not answered: the pay column keeps both geometries, by the layout hint. */
  viewerPending?: boolean;
  /** The pair chip (the frame's hole). */
  chip?: ReactNode;
  /** The recent backers' line (the frame's hole). */
  recent?: ReactNode;
}

/**
 * STEP: PLEDGE, one screen (D6): the amount, the beneficiary, the identity, the card and the
 * press. The card form (`PledgeCardForm`, its own chunk and the step's only Stripe code) mounts
 * `<Elements>` in Stripe's deferred-intent mode (`mode: "setup"`, no client secret), so it is on
 * screen before any pledge exists, and hands the press Stripe.js and its elements. The press validates the card
 * (`elements.submit()`), settles identity and the vote, then prepares the draft, records consent
 * and confirms the card (`usePledgeCommit`, Server Actions over `services/pledges`). Once the
 * provider confirms, the fan leaves by URL with the pledge's id (`?pl=`), and the next steps read
 * the confirmed row on the server.
 * ONE CARD, BEFORE AND AFTER ITS DATA. `PledgeForm` renders this in the static frame with
 * `data` null, and the same tree carries on when the data lands: nothing remounts, the markup
 * (`PledgeAmountStep`) pulses where the data is missing.
 */
export function PledgeStepIsland({ data, ...props }: Props) {
  return (
    <PledgingUiHostProvider hostname={data?.hostname ?? null}>
      <PledgeStep data={data} {...props} />
    </PledgingUiHostProvider>
  );
}

/** Where the step's links go, from its data: Rally, a confirmed pledge's next step, and the way out. */
function stepLinks({ state, entryKind, afterStep, skipStep }: PledgeData) {
  const rally = flowHref({ ...state, step: "rally" });
  return {
    rally,
    next: (pledgeId: string) => flowHref({ ...state, step: afterStep, pledgeId }),
    // Leaving without pledging: the journey skips on to Shape (C1); the takeover hands back to its
    // caller when there is one; anything else continues to Rally.
    exit: skipStep
      ? { href: flowHref({ ...state, step: skipStep }), label: PLEDGE_TAKEOVER_COPY.skipPledge }
      : { href: entryKind === "pledge" && state.back ? exitHref(state, state.back) : rally, label: PLEDGE_TAKEOVER_COPY.exitWithoutPledging },
  };
}

function PledgeStep(props: Props) {
  const pledgingUi = usePledgingUiEnabled();

  if (!pledgingUi && props.data?.entryKind === "pledge") {
    return (
      <div className={s.stepWrap} {...skeletonTarget("nominate-step")}>
        {props.chip}
        <div className={s.stepCardPledge}>
          <PledgeNotice
            body={PLEDGE_TAKEOVER_COPY.refusedBody}
            tone="warn"
            testId="pledge-refused"
            action={
              <SiteLink className={s.btnSecondary} href={flowHref({ ...props.data.state, step: "rally" })} scroll={false}>
                {PLEDGE_TAKEOVER_COPY.refusedAction}
              </SiteLink>
            }
          />
        </div>
      </div>
    );
  }

  return <PledgeStepBody {...props} />;
}

function PledgeStepBody({ data, viewer, viewerPending = false, chip, recent }: Props) {
  const router = useRouter();
  /* Stripe.js and the card form's elements, handed up by the card form once it is up (`PledgeCardForm`). */
  const [pay, setPay] = useState<PledgePay | null>(null);
  const speaker = data?.speaker ?? null;
  const show = data?.show ?? null;
  const entryKind = data?.entryKind ?? "pledge";

  /* The fan's pick; until they make one, the show's opening amount (none before the data). */
  const [pickedAmount, setPledgeAmount] = useState<number | null | undefined>(undefined);
  const pledgeAmount = pickedAmount !== undefined ? pickedAmount : show ? openingPledgeAmountCents(show.pledgeAmounts ?? null) : null;
  const [pledgeIsPublic, setPledgeIsPublic] = useState(true);
  const [pledgeIdentity, setPledgeIdentity] = useState<PledgeIdentityFields>({ firstName: "", lastName: "", email: "" });
  const [pledgeVerifying, setPledgeVerifying] = useState(false);
  const [justPledged, setJustPledged] = useState<{ cents: number; id: string } | null>(null);
  /* The whole press, card validation and vote included, so a second press cannot start. */
  const [pressing, setPressing] = useState(false);
  /* Which part of the press is running, for the checklist under the button. Null: no press. */
  const [pressPhase, setPressPhase] = useState<PledgePressPhase | null>(null);
  /* Fixed at the press: whether this press casts the vote (and so shows the vote line). */
  const [pressCastsVote, setPressCastsVote] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);

  const pledgeOtp = useOtpVerification({
    email: pledgeIdentity.email.trim().toLowerCase(),
    userMetadata: { first_name: pledgeIdentity.firstName.trim(), last_name: pledgeIdentity.lastName.trim() },
  });

  /* A visitor who verified their email on this step is signed in from here on (their own session). */
  const [verifiedAs, setVerifiedAs] = useState<BackingViewer | null>(null);
  const fan = viewer ?? verifiedAs;
  const vote = useBackingVote({ kind: "pledge", speaker, show, isPublic: pledgeIsPublic, viewer: fan });
  const voteWritten = vote.status === "done";
  // A pledge backs a nomination the fan voted for: the takeover and the journey write it first.
  const owesVote = entryKind === "pledge" && !vote.hasExistingVote;
  const castsItsVote = owesVote && !voteWritten;

  const pledgeCommit = usePledgeCommit({
    speaker,
    show,
    beneficiary: data?.beneficiary ?? null,
    amountCents: pledgeAmount,
    isPublic: pledgeIsPublic,
    recordLocalPledge: (entry) => writeLocalPledge(entry.podcastId, entry.nomineeProfileId, entry.amountCents),
    onConfirmed: (committed) => setJustPledged({ cents: committed.total_amount_cents ?? pledgeAmount ?? 0, id: committed.id }),
  });

  const signedInAs = fan ? { name: `${fan.firstName} ${fan.lastName}`.trim(), email: fan.email } : null;

  /**
   * The one press. Card first, so a mistyped card is caught before anything is written; then the
   * vote this pledge is keyed to; then the chokepoint, which prepares, records consent and
   * confirms the card in that order.
   */
  const press = async () => {
    setCardError(null);
    // The press is inert until the email is verified (B3); this is the belt to that brace.
    if (vote.needsIdentity || !pay) return;
    const { stripe, elements } = pay;
    // A pledge in flight or a pending verdict: the card may be saved already.
    if (!pledgeCommit.canSubmit) return;
    setPressing(true);
    // The moment a confirmed pledge plays: its chunk, fetched while the press runs.
    preloadPledgeCelebration();
    setPressCastsVote(castsItsVote);
    setPressPhase("card");
    try {
      const submitted = await elements.submit();
      if (submitted.error) {
        setCardError(submitted.error.message ?? null);
        return;
      }
      if (castsItsVote) {
        setPressPhase("vote");
        if (!(await vote.ensure(null))) return;
      }
      setPressPhase("save");
      await pledgeCommit.commit(async (clientSecret) => {
        const confirmed = await stripe.confirmSetup({ elements, clientSecret, redirect: "if_required" });
        // The card is saved: what is left is the provider's verdict (the commit's poll).
        if (!confirmed?.error) setPressPhase("confirm");
        return confirmed;
      });
    } finally {
      // A refusal, a late verdict or a confirmed pledge: the list goes, the step's own notice
      // (or the celebration) says what happened.
      setPressing(false);
      setPressPhase(null);
    }
  };

  const links = data ? stepLinks(data) : null;

  // The page the fan goes to next, prefetched whole (page.md §11): the journey's "Skip for now"
  // (Shape) while the form is up; once the provider confirmed the pledge, its next step with the
  // pledge's id, while the celebration plays. Nothing before a confirmation names that id.
  useNextStepPrefetch(!links ? null : justPledged ? links.next(justPledged.id) : data?.skipStep ? links.exit.href : null);

  if (justPledged && links && speaker && show) {
    return (
      <PledgeCelebration
        amountCents={justPledged.cents}
        speaker={speaker}
        show={show}
        onDone={() => router.push(links.next(justPledged.id), { scroll: false })}
      />
    );
  }

  /* While the code box is up it states the code's and the vote's errors itself. */
  const verificationShown = pledgeOtp.showOtpInput || pledgeVerifying;

  const rallyLink = (href: string, label: string) => (
    <SiteLink className={s.btnSecondary} href={href} scroll={false}>
      {label}
    </SiteLink>
  );
  // A press needs the data, so these never show before it.
  const pressNotice = !links ? null : pledgeCommit.status === "confirming" ? (
      <PledgeNotice
        title={PLEDGE_TAKEOVER_COPY.confirmingTitle}
        body={pledgeCommit.message ?? PLEDGE_TAKEOVER_COPY.confirmingBody}
        testId="pledge-confirming"
        action={rallyLink(links.rally, PLEDGE_TAKEOVER_COPY.confirmingAction)}
      />
    ) : pledgeCommit.status === "unavailable" ? (
      <PledgeNotice
        body={pledgeCommit.message ?? PLEDGE_TAKEOVER_COPY.refusedBody}
        tone="warn"
        testId="pledge-refused"
        action={rallyLink(links.rally, PLEDGE_TAKEOVER_COPY.refusedAction)}
      />
    ) : null;

  return (
    <PledgeAmountStep
      pending={!data}
      speaker={speaker}
      show={show}
      chip={chip}
      recent={recent}
      beneficiaryState={pledgeCommit.beneficiaryState}
      beneficiaryRetrying={pledgeCommit.beneficiaryRetrying}
      selectedBeneficiary={pledgeCommit.beneficiary}
      onPickBeneficiary={pledgeCommit.pickBeneficiary}
      configuredPresets={show?.pledgeAmounts ?? null}
      amountCents={pledgeAmount}
      onAmount={setPledgeAmount}
      isPublic={pledgeIsPublic}
      onIsPublic={setPledgeIsPublic}
      stats={data?.stats ?? null}
      identity={vote.needsIdentity ? { fields: pledgeIdentity, onFields: setPledgeIdentity } : null}
      onSendCode={() => void pledgeOtp.requestOtp()}
      sendingCode={pledgeOtp.isLoading && !pledgeOtp.showOtpInput}
      signedInAs={signedInAs}
      // Signed in by the hint, their part not in yet: the card form's geometry, pulsing.
      viewerPending={viewerPending && !fan}
      verification={
        verificationShown
          ? {
              email: pledgeIdentity.email.trim().toLowerCase(),
              isLoading: pledgeOtp.isLoading || pledgeVerifying,
              error: pledgeOtp.error ?? vote.message,
              onComplete: (code) => {
                void (async () => {
                  // Held across both awaits.
                  setPledgeVerifying(true);
                  try {
                    const verified = await pledgeOtp.verifyOtp(code);
                    if (!verified || "error" in verified) return;
                    // Signed in: a write for the exits (the caller's page shows the fan signed out, `flowExit.ts`).
                    noteFlowWrite();
                    // A new account is owed onboarding on the page the flow exits to. Recorded,
                    // not announced: the URL picks it up at the next step change, not mid-payment.
                    if (verified.isNewUser) rememberOnboarding("email");
                    if (castsItsVote && !(await vote.ensure(pledgeIdentity, { verifiedIdentity: true }))) return;
                    // Verified: the fields give way to the card, under the address just proved.
                    const typed = { firstName: pledgeIdentity.firstName.trim(), lastName: pledgeIdentity.lastName.trim(), email: pledgeIdentity.email.trim().toLowerCase() };
                    setVerifiedAs({ ...typed, hasVoted: castsItsVote });
                    pledgeOtp.resetOtpState();
                  } finally {
                    setPledgeVerifying(false);
                  }
                })();
              },
              onBack: pledgeOtp.resetOtpState,
            }
          : null
      }
      castsVote={castsItsVote}
      publicChoiceLocked={voteWritten}
      // Sending a code is the Send code button's own state, not a vote write.
      committing={vote.working || pledgeVerifying}
      submitting={pressing || pledgeCommit.submitting}
      pressProgress={pledgeProgressLines(pressPhase, pressCastsVote)}
      cardReady={cardReady && !!pay}
      canSubmit={pledgeCommit.canSubmit}
      commitError={cardError ?? pledgeCommit.error ?? (verificationShown ? null : pledgeOtp.error ?? vote.message)}
      cardSlot={
        <PledgeCardForm amountCents={pledgeAmount} beneficiary={pledgeCommit.beneficiary} isPublic={pledgeIsPublic} onReady={() => setCardReady(true)} onPay={setPay} />
      }
      pressNotice={pressNotice}
      onContinue={() => void press()}
      exit={links?.exit ?? null}
    />
  );
}
