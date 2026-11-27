"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { ArrowRight } from "lucide-react";
/* The boost button's colour, from the one module that owns it (see PledgeSteps for the same import). */
import { BACKING_FILL_BOOST } from "@/lib/nomination/backingButtonFill";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useNextStepPrefetch } from "@/app/_shared/primitives/nextStepPrefetch";
import { Bone, skeletonId, skeletonTarget, TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { BOOST_TAKEOVER_COPY as COPY, BOOST_TAKEOVER_LINES as LINES, boostAmountState, OPENING_BOOST_AMOUNT_CENTS } from "@/lib/nominate/boostLogic";
import { pledgeIdentityState, type PledgeIdentityFields } from "@/lib/nominate/pledgeLogic";
import { cn } from "@/utils/utils";
import s from "../nominate.module.css";
import { PENDING, pendingProps } from "../pulses";
import { useStepData } from "./StepData";
import { useBoostCommit } from "../hooks/useBoostCommit";
import { useBackingVote } from "../hooks/useBackingVote";
import { backerCardName, resolveBackerIdentity } from "../hooks/backerIdentity";
import { exitHref, flowHref, type FlowUrlState } from "../../_lib/state";
import type { BackingViewer } from "../../_lib/backingViewer";
import { noteFlowWrite, onExitClick } from "./flowExit";

/*
 * Lazy, each its own chunk (`dynamic` from this client module splits; from the server frame it
 * would not, `lazy.tsx`). The ladder and the identity block are in the frame, so `ssr` stays on;
 * the pay card, the celebration and the dialogs exist only after a press.
 */
export const BoostAmountLadder = dynamic(() => import("./BoostSteps").then((m) => m.BoostAmountLadder));
export const BoostIdentity = dynamic(() => import("./BoostSteps").then((m) => m.BoostIdentity));
const BoostVoteError = dynamic(() => import("./BoostSteps").then((m) => m.BoostVoteError));
const BoostPayCard = dynamic(() => import("./BoostPay").then((m) => m.BoostPayCard), { ssr: false, loading: () => <PayCardPulse /> });
const BoostCelebration = dynamic(() => import("./BoostCelebration").then((m) => m.BoostCelebration), {
  ssr: false,
  loading: () => <div className={s.pledged} aria-busy="true" />,
});
const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog));

/** What the boost step's page publishes to its controls (`boostData`, frames/BoostFrame.tsx). */
export type BoostData = { speaker: LiveSpeaker; show: LiveShow; state: FlowUrlState };

/* The pair before the step publishes it. Nothing reads it for real: every press waits for the data. */
const NO_SPEAKER: LiveSpeaker = { key: "", slug: null, handle: null, name: "", shortName: "", imageUrl: "", openCount: null, totalVotes: null };
const NO_SHOW: LiveShow = { key: "", slug: "", id: null, name: "", imageUrl: "", totals: null, domains: [] };

type BoostForm = {
  /** The step's data, null until the facts hole publishes it (the controls pulse until then). */
  data: BoostData | null;
  amountCents: number | null;
  setAmountCents: (cents: number | null) => void;
  isPublic: boolean;
  setIsPublic: (next: boolean) => void;
  identity: PledgeIdentityFields;
  setIdentity: (next: PledgeIdentityFields) => void;
  /** The signed-in fan (their viewer part), null signed out, undefined while that is not known yet. */
  viewer: BackingViewer | null | undefined;
  /** Called by the viewer piece: the fan it names, or null when the part answered nothing. */
  setKnownViewer: (viewer: BackingViewer | null) => void;
  vote: ReturnType<typeof useBackingVote>;
  onContinue: () => void;
};

const BoostFormContext = createContext<BoostForm | null>(null);

export function useBoostForm(): BoostForm {
  const form = useContext(BoostFormContext);
  if (!form) throw new Error("useBoostForm outside BoostStepIsland");
  return form;
}

/**
 * STEP: BOOST (and its Checkout screen), around the step's static frame (`frames/BoostFrame.tsx`):
 * `chip` and `children` (the amount card) are the frame's, rendered at deploy; this island holds
 * the form's state for the controls inside it. The vote is written at Continue (shallow identity,
 * no code; an email with an account signs in with its code first), Stripe's embedded Checkout on
 * the pay screen, and the celebration only once the server's row reads `paid` (Server Actions over
 * `services/boosts`). Amount → Checkout stays in this island because a live Checkout session
 * cannot be reloaded into; the fan leaves by URL with the boost's id (`?bo=`).
 */
export function BoostStepIsland({ chip, children }: { chip: ReactNode; children: ReactNode }) {
  const data = useStepData<BoostData>();
  const router = useRouter();
  const { status } = useViewer();

  const [phase, setPhase] = useState<"boost" | "pay">("boost");
  const [amountCents, setAmountCents] = useState<number | null>(OPENING_BOOST_AMOUNT_CENTS);
  const [isPublic, setIsPublic] = useState(true);
  const [identity, setIdentity] = useState<PledgeIdentityFields>({ firstName: "", lastName: "", email: "" });
  const [justBoosted, setJustBoosted] = useState<{ cents: number; id: string } | null>(null);
  const [known, setKnown] = useState<{ viewer: BackingViewer | null } | null>(null);
  const setKnownViewer = useCallback((viewer: BackingViewer | null) => setKnown({ viewer }), []);
  const viewer = status === "out" ? null : status === "in" && known ? known.viewer : undefined;

  const speaker = data?.speaker ?? NO_SPEAKER;
  const show = data?.show ?? NO_SHOW;
  const vote = useBackingVote({ kind: "boost", speaker, show, isPublic, viewer: viewer ?? null });
  const voteWritten = vote.status === "done";

  // The name stored on the boost row (and later printed on the card).
  const displayName = backerCardName(resolveBackerIdentity(vote.needsIdentity ? identity : null, viewer ?? null), isPublic);

  const boostCommit = useBoostCommit({
    speaker,
    show,
    armed: phase === "pay",
    amountCents,
    displayName,
    onConfirmed: (recorded) => setJustBoosted({ cents: recorded.amountCents, id: recorded.boostId }),
  });

  // The celebration's chunk, fetched while the fan pays, so the moment does not wait on it.
  useEffect(() => {
    if (phase === "pay") void import("./BoostCelebration");
  }, [phase]);

  // Shape after the boost, with the paid boost's id: prefetched whole while the celebration plays
  // (page.md §11). Only once the server's row reads paid; nothing before names that id.
  const afterBoostHref = justBoosted && data ? flowHref({ ...data.state, step: "backingComment", boostId: justBoosted.id }) : null;
  useNextStepPrefetch(afterBoostHref);

  if (justBoosted && data && afterBoostHref) {
    return (
      <BoostCelebration
        amountCents={justBoosted.cents}
        speaker={data.speaker}
        show={data.show}
        onDone={() => router.push(afterBoostHref, { scroll: false })}
      />
    );
  }

  // The typed email has an account: once its code checks out, the press goes on as that profile.
  const continueAfterCode = async () => {
    // A sign-in is a write for the exits: the caller's page shows the fan signed out (`flowExit.ts`).
    noteFlowWrite();
    vote.clearCodeSent();
    if (await vote.ensure(identity, { verifiedIdentity: true })) setPhase("pay");
  };

  const form: BoostForm = {
    data,
    amountCents,
    setAmountCents,
    isPublic,
    setIsPublic,
    identity,
    setIdentity,
    viewer,
    setKnownViewer,
    vote,
    onContinue: () => {
      void (async () => {
        if (!voteWritten && !(await vote.ensure(vote.needsIdentity ? identity : null))) return;
        setPhase("pay");
      })();
    },
  };
  const rallyHref = data ? flowHref({ ...data.state, step: "rally" }) : "";

  return (
    <BoostFormContext.Provider value={form}>
      {vote.codeSentTo ? <SignInDialog codeSentTo={vote.codeSentTo} onClose={vote.clearCodeSent} onSignedIn={() => void continueAfterCode()} /> : null}
      <div className={s.stepWrap} {...skeletonId("nominate-step")} {...skeletonTarget("nominate-step")}>
        {chip}
        {/* Kept mounted on the pay screen, so Back finds the amount as the fan left it. */}
        <div className={phase === "boost" ? "contents" : "hidden"}>{children}</div>
        {phase === "pay" ? (
          <BoostPayCard
            amountCents={amountCents ?? 0}
            checkoutOptions={
              boostCommit.status === "unavailable" || boostCommit.status === "confirming" || boostCommit.status === "confirmed"
                ? null
                : boostCommit.checkoutOptions
            }
            status={boostCommit.status}
            error={boostCommit.error}
            onRetry={boostCommit.retry}
            onBack={() => setPhase("boost")}
            rallyHref={rallyHref}
          />
        ) : null}
      </div>
    </BoostFormContext.Provider>
  );
}

/** The pay card's box while its chunk loads: Stripe's reserved height, pulsing. */
function PayCardPulse() {
  return (
    <div className={s.stepCardPledge} aria-busy="true">
      <h2 className={s.stepTitlePledge}>{COPY.payTitle}</h2>
      <p className={`${s.stepSub} ${s.stepSubLead}`}>
        <TextBone text={LINES.payLead("$1,000")} />
      </p>
      <div className={s.boostPayFrame}>
        <div className={s.boostCheckoutBox}>
          <Bone className={s.pledgeCardBone} />
        </div>
      </div>
    </div>
  );
}

/** The public-name toggle. Its note (one line, always there) depends on the viewer: until that is known, a signed-in hint pulses it. */
export function BoostPublicToggle() {
  const { data, isPublic, setIsPublic, vote, viewer } = useBoostForm();
  const locked = vote.status === "done";
  const voteNote = (
    <span className={s.pledgeToggleNote} style={{ display: "block" }}>
      {COPY.publicToggleVoteNote}
    </span>
  );
  return (
    <label className={s.pledgeToggle}>
      <input
        type="checkbox"
        {...pendingProps(data !== null, s.pledgeToggleBox)}
        checked={isPublic}
        disabled={data === null || locked}
        data-testid="boost-public-toggle"
        onChange={(event) => setIsPublic(event.target.checked)}
      />
      <span>
        <span className={s.pledgeToggleLabel}>{COPY.publicToggleLabel}</span>
        {locked ? (
          // A vote that was there before this boost is not re-written: the note says so, not that this choice recorded it.
          <span className={s.pledgeToggleNote} style={{ display: "block" }} data-testid="boost-public-locked">
            {vote.voteExisted ? COPY.publicToggleVotedLockedNote : COPY.publicToggleLockedNote}
          </span>
        ) : viewer === undefined ? (
          // Signed out, the vote is always still to cast; signed in, whether it exists waits for the viewer part.
          <>
            <span className="[html[data-auth=in]_&]:hidden">{voteNote}</span>
            <span className={cn(s.pledgeToggleNote, "hidden [html[data-auth=in]_&]:block")}>
              <TextBone text={COPY.publicToggleVoteNote} />
            </span>
          </>
        ) : !vote.hasExistingVote ? (
          voteNote
        ) : (
          // The vote exists and is not re-written: the choice is the boost's (the line stays, so nothing moves).
          <span className={s.pledgeToggleNote} style={{ display: "block" }} data-testid="boost-public-voted">
            {COPY.publicToggleVotedNote}
          </span>
        )}
      </span>
    </label>
  );
}

/** The step's forward row: Back (its href follows the URL) and Continue, the primary press, pending until the data and the viewer are known. */
export function BoostActions() {
  const { data, amountCents, identity, vote, viewer, onContinue } = useBoostForm();
  const ready = data !== null && viewer !== undefined;
  const committing = vote.working;
  const amount = boostAmountState(amountCents);
  const identityOk = !vote.needsIdentity || pledgeIdentityState(identity).valid;
  const canContinue = amount.valid && identityOk && !committing;
  const blockedReason =
    !ready || committing ? null : !amount.valid && amount.reason === "empty" ? COPY.amountEmpty : !identityOk ? COPY.identityIncomplete : null;
  const continueClass = `${s.btnBoost} ${BACKING_FILL_BOOST}`;
  const exit = data ? (data.state.back ? exitHref(data.state, data.state.back) : flowHref({ ...data.state, step: "rally" })) : null;
  return (
    <>
      {vote.message ? <BoostVoteError body={vote.message} /> : null}
      <div className={s.stepActions}>
        {exit ? (
          // A link, held while the vote is written; the hand-back to a caller goes back through history when it can (`flowExit.ts`).
          <SiteLink
            className={s.btnQuiet}
            href={exit}
            scroll={false}
            onClick={(e) => onExitClick(e, exit)}
            aria-disabled={committing || undefined}
            tabIndex={committing ? -1 : undefined}
            style={committing ? { pointerEvents: "none", opacity: 0.55 } : undefined}
          >
            {COPY.exitWithoutBoosting}
          </SiteLink>
        ) : (
          <span className={cn(s.btnQuiet, PENDING)} aria-disabled="true">
            {COPY.exitWithoutBoosting}
          </span>
        )}
        <div className={s.stepActionsEnd}>
          {/* Sky, because this is the boost button: one act, one colour, every surface. */}
          <button
            type="button"
            {...(ready ? { className: continueClass, disabled: !canContinue } : pendingProps(false, continueClass))}
            onClick={onContinue}
            data-testid="boost-continue"
          >
            {committing ? COPY.votingBusy : COPY.amountContinue}
            {committing ? null : <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {blockedReason ? (
        <p className={s.pledgeSubNote}>{blockedReason}</p>
      ) : !ready ? (
        // Before the data a signed-out fan's fields are empty, so the note will say so: its line is
        // in the frame (the hint picks it), and Continue does not move when the data lands.
        <p className={cn(s.pledgeSubNote, "[html[data-auth=in]_&]:hidden")}>{COPY.identityIncomplete}</p>
      ) : null}
    </>
  );
}

/**
 * THE BOOST STEP'S VIEWER PIECE (`loadNominateViewerPart("boost")`): the signed-in fan named in
 * place of the identity fields, handed to the form so the vote and the boost row are theirs.
 */
export function BoostViewerKnown({ viewer }: { viewer: BackingViewer }) {
  const { setKnownViewer } = useBoostForm();
  useLayoutEffect(() => setKnownViewer(viewer), [setKnownViewer, viewer]);
  return (
    <p className={s.pledgeIdentityKnown} data-testid="boost-identity-known">
      {LINES.boostingAs(`${viewer.firstName} ${viewer.lastName}`.trim(), viewer.email)}
    </p>
  );
}
