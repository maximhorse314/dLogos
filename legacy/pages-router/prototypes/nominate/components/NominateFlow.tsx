import {
  LEGACY_PLEDGE_COPY as PLEDGE_TAKEOVER_COPY,
  LEGACY_PLEDGE_LINES as PLEDGE_TAKEOVER_LINES,
} from "./legacyPledgeCopy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useTheme } from "next-themes";
import { Elements } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";
import type { Show, Speaker } from "./data";
import {
  entryStepFor,
  payoffFromStatus,
  railFor,
  railStepFor,
  resolveEntry,
  STEP_LABELS,
  STEPS,
  type FlowEntry,
  type NominateSurface,
  type Side,
  type Step,
} from "./logic";
import { resolvedPairStatus, useCatalystResearch, useNominationCatalysts, useNominationCustomCards, usePairStatus } from "./useLiveRails";
import { PairStage } from "./PairStage";
import { NextUpStep } from "./NextUpStep";
import { CommentStep, RallyStep } from "./Steps";
import { VotedOverlay } from "./VotedOverlay";
import { PledgeCelebration } from "./PledgeCelebration";
import { BoostCelebration } from "./BoostCelebration";
import { VoiceRecordPanel } from "./VoiceRecordPanel";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import {
  savePendingFlow,
  speakerFromRecord,
  showFromRecord,
  peekPendingFlow,
  clearPendingFlow,
  recordMatchesPair,
} from "./pendingFlow";
import { useVoteCommit } from "./useVoteCommit";
import { useVoiceCommit, type VoiceRecording } from "./useVoiceCommit";
import { usePledgeCommit } from "./usePledgeCommit";
import { usePledgeVoteGate } from "./usePledgeVoteGate";
import { usePledgeVoteFirst } from "./usePledgeVoteFirst";
import {
  PledgeAmountStep,
  PledgeNotice,
  PledgePayStep,
  PledgePaymentForm,
  PledgeRegistering,
} from "./PledgeSteps";
import { PairChip } from "./PairChip";
import { BoostAmountStep, BoostPayStep } from "./BoostSteps";
import { useBoostCommit } from "./useBoostCommit";
import { useBoostVoteFirst } from "./useBoostVoteFirst";
import { OPENING_BOOST_AMOUNT_CENTS } from "./boostLogic";
import { useNominationBoostSummary } from "@/hooks/useNominationBoostSummary";
import {
  openingPledgeAmountCents,
  pledgeCastsVote,
  takeoverPledgeStats,
  type PledgeIdentityFields,
} from "./pledgeLogic";
import { useBackerCardName } from "./backerIdentity";
import { useNominationPledgeData } from "@/components/nomination/useNominationPledgeData";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import type { LocalPledgeMirror } from "@/lib/pledging/commitPledge";
import type { PledgeContract } from "@/interfaces/pledge";
import type { SignaturePostData } from "@/lib/nomination/postNominationSignature";
import { useTeaserNominations } from "@/hooks/queries/useTeaserNominations";
import { teaserPicks, toTeaserPairs } from "./teaserData";
import type { TeaserPair } from "./SocketTeaser";

/*
 * Lazily memoized, NOT called at module scope.
 *
 * At module scope `loadStripe` fires a request to Stripe the moment this chunk is
 * evaluated — and this module is in the import graph of `pages/nominate.tsx` and of
 * the engage provider, so every visitor to every page carrying that chunk would load
 * Stripe.js whether or not they ever open a pledge. Memoizing keeps the promise
 * identity stable across renders, which is what <Elements> needs; deferring the call
 * to first use is what keeps it off everyone else\'s page. Same shape as
 * pages/pledges/[id]/update-card.tsx, which names this pattern.
 */
let stripePromise: Promise<Stripe | null> | null = null;
function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "");
  }
  return stripePromise;
}

/**
 * Composition root and step machine for the create-nomination flow.
 *
 * Ways in (logic.ts::FlowEntry):
 * - "nominate": the full journey — pick a pair, vote at the comment commit,
 *   rally, deck.
 * - "quick": a card's Vote button. The full journey's second half with the pair
 *   locked: Comment (which is where the vote is written), rally, deck. Same
 *   commit as "nominate", so the vote, its analytics and its comment all ride
 *   the one chokepoint.
 * - "voice": the already-voted entry ("Add your voice"). The pair is locked,
 *   the flow starts at Comment, and the commit attaches words / a real
 *   recording to the EXISTING signature instead of casting anything.
 * - "rally": share-only over an existing nomination (the Rally buttons). One
 *   step, the new share card and platform row, ?ref= attribution carried.
 * - "boost": the boost takeover (t123). Locked pair, Boost → Pay → Rally: the
 *   vote is written at Continue (shallow identity, no OTP), Stripe's embedded
 *   Checkout takes the money, and the rally step carries the boost card.
 */
export interface NominateFlowProps {
  /**
   * A side the caller already knows. The modal passes these as props; the
   * page resolves them from the URL. Either may be null.
   *
   * On the "nominate" entry a pre-seeded side arrives ALREADY LANDED — its
   * socket is filled and the other rail takes the focus beat — but it stays
   * swappable. Voice and rally entries lock the pair: they are about an
   * existing nomination, so swapping a side would change the subject.
   */
  initialSpeaker?: Speaker | null;
  initialShow?: Show | null;
  /** How the flow opens. Defaults to the full journey. */
  entry?: FlowEntry;
  /**
   * Fires once the vote has actually committed, with the pair it committed
   * FOR — which may not be the seeded pair, since a seeded side stays
   * swappable. The page behind a modal uses this to refresh its own counts.
   *
   * The third argument is the server's own signature row, when the flow has one
   * to give. APPENDED rather than folded into the existing two, so every caller
   * that only wants the pair keeps compiling. It is present for the entries whose
   * commit writes the row (the journey and a card's quick vote) and absent where
   * the flow never sees one — the pledge entry's vote-first write reports the
   * pair alone, and an already-voted entry writes no vote at all.
   */
  onVoteCommitted?: (speaker: Speaker, show: Show, signature?: SignaturePostData) => void;
  /** Fires once a voice entry's comment/recording is saved (voice entry only). */
  onVoiceSaved?: (comment: string) => void;
  /**
   * Fires ONLY on provider confirmation, never on click (round 8's rule, and the
   * reason it is a rule: committing when the fan pressed Confirm would put a
   * pledge on the board for a card that had not gone through).
   */
  onPledgeCommitted?: (pledge: PledgeContract) => void;
  /** Fires ONLY once the server's boost row reads paid, never on Stripe's client callback. */
  onBoostCommitted?: (boost: { amountCents: number; boostId: string }) => void;
  /** Track B's `localPledge` writer (S7), passed to the commit chokepoint. */
  recordLocalPledge?: (entry: LocalPledgeMirror) => void;
  /**
   * True while the flow must not be dismissed by a keystroke: a submission is in
   * flight or the card is saved and the pledge is still being recorded. The shell
   * owns Escape and the backdrop, so it has to be told (S2).
   */
  onInterruptibleChange?: (interruptible: boolean) => void;
  /**
   * How a terminal step leaves a modal mount (the rally entry's Done). A page
   * mount may omit it; the flow then falls through to the deck.
   */
  onRequestClose?: () => void;
  /**
   * How a terminal step leaves for ANOTHER PAGE (the deck's "Explore more
   * nominations" and "Go to your dashboard").
   *
   * Separate from `onRequestClose` on purpose: closing and navigating are one
   * act with an order to it, and only the shell knows that order. A modal mount
   * has to dismiss the takeover as part of the navigation — a plain `<Link>`
   * changes the route BEHIND a dialog that is still covering the viewport, so
   * to the fan nothing happens at all. A page mount omits it and the links
   * navigate on their own.
   */
  onNavigateAway?: (href: string) => void;
  /**
   * Where this flow was opened from, for analytics. The page and the modal
   * are the same flow and must be tellable apart in the funnel.
   */
  surface?: NominateSurface;
}

export type { NominateSurface } from "./logic";

export function NominateFlow({
  initialSpeaker = null,
  initialShow = null,
  entry,
  surface = "nominate_page",
  onVoteCommitted,
  onVoiceSaved,
  onPledgeCommitted,
  onBoostCommitted,
  recordLocalPledge,
  onInterruptibleChange,
  onRequestClose,
  onNavigateAway,
}: NominateFlowProps = {}) {
  /*
   * `surface` matters for chrome: this flow was built as a full PAGE and
   * brings its own wordmark and Reset button, both of which are wrong inside
   * a dialog that already sits over the app and owns its own close.
   */
  const inModal = surface === "engage_modal";
  /*
   * Resolved once, from the pair the flow OPENED with: voice and rally are
   * claims about an existing nomination, so they need the whole pair up front
   * and keep it. resolveEntry degrades an entry that arrived without one to
   * the full journey rather than rendering a comment box about half a pairing.
   */
  const pledgingUi = usePledgingUiEnabled();

  /*
   * Whether the takeover is drawing itself dark, for the ONE thing this
   * stylesheet cannot reach: the Stripe PaymentElement, which is an iframe and
   * takes its palette from an `appearance` object rather than from CSS.
   *
   * Everything else themes in `nominate.module.css` via a `:global(.dark) .root`
   * token block, so nothing else in this component needs to know.
   *
   * MOUNT-GATED on purpose (the pattern components/TopNavbar.tsx names): next-themes
   * reads the theme from localStorage, so `resolvedTheme` is undefined during SSR and
   * on the first client render. Branching on it before mount is a hydration mismatch.
   * Until it settles this is `false`, i.e. the light appearance — which is also what
   * a signed-out visitor gets, since signed-out is forced light app-wide.
   */
  const { resolvedTheme } = useTheme();
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    setThemeReady(true);
  }, []);
  const flowIsDark = themeReady && resolvedTheme === "dark";
  /*
   * The pair is frozen at open; the pledging flag is not, because it only settles
   * after mount (`lib/pledging/pledgingUi`). So the OPEN-TIME inputs are what is held
   * in state and the entry is re-resolved when the flag lands — which can only ever
   * ADD the pledge step to a voted journey a beat after hydration, never move the
   * step the fan is standing on.
   */
  const [openedWith] = useState(() => ({
    entry,
    speaker: initialSpeaker,
    show: initialShow,
  }));
  const flowEntry: FlowEntry = useMemo(
    () => resolveEntry(openedWith.entry, openedWith.speaker, openedWith.show, pledgingUi),
    [openedWith, pledgingUi]
  );
  const locked = flowEntry.kind !== "nominate";

  /*
   * Has this fan already voted for this nomination?
   *
   * IT NO LONGER DECIDES THE RAIL, and that is AR-1. P5-R2 routed a fan who had not
   * voted through the Comment step before letting them pledge; pledging is an
   * independent path now, so the read only decides whether the pledge step's submission
   * also writes a vote. `pledgeCastsVote` treats every answer but a resolved "voted" as
   * "write it", which is safe because the write is idempotent.
   */
  const voteGate = usePledgeVoteGate({
    speaker: initialSpeaker,
    show: initialShow,
    enabled: flowEntry.kind === "pledge",
  });
  const pledgeOwesVote = flowEntry.kind === "pledge" && pledgeCastsVote(voteGate);

  const entryStep: Step = entryStepFor(flowEntry);
  /** The steps this entry actually charts. A subsequence of STEPS, never `pay`. */
  const rail: Step[] = useMemo(() => railFor(flowEntry), [flowEntry]);
  /**
   * Does this entry have a pledge stage at all?
   *
   * READ OFF THE RAIL rather than off the entry kind, because two entries now
   * carry one: the pledge takeover, and the page's own vote continuing through
   * Comment into Pledge. Everything the pledge machinery is armed by keys on
   * this, so a voted entry whose pairing cannot carry a pledge (resolveEntry
   * dropped the flag) prepares nothing.
   */
  const hasPledgeStep = rail.includes("pledge");
  /** Does this entry have a boost stage? Only the boost takeover charts one. */
  const hasBoostStep = rail.includes("boost");
  /**
   * The already-voted entries. Both attach words to a signature that EXISTS and
   * neither may cast a second vote, which is the one property this flag is for.
   */
  const attachesToExistingVote = flowEntry.kind === "voice" || flowEntry.kind === "voted";
  /**
   * Entries that should READ (never write) whatever comment already sits on the
   * signature, so the rally step's opening line can fold it in the same way
   * production's ChangeOrgRallyStep does. A rally entry has no comment step of
   * its own — it never PUTs anything — but if the fan already said something
   * (e.g. from an earlier pass through the full journey), the standalone Rally
   * step should still greet them with their own words, not silence.
   */
  const readsExistingComment = attachesToExistingVote || flowEntry.kind === "rally";

  const [step, setStep] = useState<Step>(entryStep);
  /*
   * The furthest step the fan has actually reached. Tracked separately from
   * the current step so the rail stays navigable after they go back: having
   * been to Rally once, Rally is still a place they can return to.
   */
  const [reached, setReached] = useState<Step>(entryStep);
  const [speaker, setSpeaker] = useState<Speaker | null>(initialSpeaker);
  const [show, setShow] = useState<Show | null>(initialShow);
  const [comment, setComment] = useState("");
  /** The captured take on a voice entry, uploaded at the commit. */
  const [voiceRecording, setVoiceRecording] = useState<VoiceRecording | null>(null);
  /*
   * The fan's edited share message, or null while they have not touched
   * it and the derived one stands. It lives here rather than inside the
   * rally step because that step unmounts whenever they navigate away, and
   * an edit that vanishes on a trip back through the stepper is worse than
   * no edit box at all. Re-pairing clears it, since a message naming the
   * old pair would be wrong about the new one.
   */
  const [messageEdit, setMessageEdit] = useState<string | null>(null);
  /**
   * The "Vote recorded" beat. It fires when the vote is genuinely recorded —
   * after the comment step commits — not when the pairing completes. Only the
   * full journey earns it: a voice entry's commit saved a comment, not a vote,
   * and claiming otherwise would be false.
   */
  const [justVoted, setJustVoted] = useState(false);
  /** Cents of a pledge confirmed a moment ago; non-null shows the celebration. */
  const [justPledged, setJustPledged] = useState<number | null>(null);
  /** Cents of a boost the server recorded a moment ago; non-null shows the sky celebration. */
  const [justBoosted, setJustBoosted] = useState<number | null>(null);
  /*
   * The invite code the commit just returned, threaded into the rally step's share
   * links as ?ref=.
   *
   * The rally entry gets its code from the caller (it opened over a vote cast long
   * ago); an entry that casts the vote HERE has to take it from the row it just
   * wrote, and until this existed it took nothing — so every share from a journey
   * or a card vote went out unattributed while the old engage modal, which threaded
   * `signature.invite_code` into exactly the same place, did not.
   */
  const [committedInviteCode, setCommittedInviteCode] = useState<string | null>(null);
  /*
   * The board position the commit just returned, for the rally step's "Voter #N"
   * card.
   *
   * The SAME shape and the same reasoning as the invite code above: a rally entry
   * is handed its ordinal by the caller (its vote predates this flow), while an
   * entry that casts the vote HERE has to take it from the row it just wrote. The
   * signature carries both facts, so keeping one and dropping the other is what
   * left every journey fan without the card their vote had just earned them.
   */
  const [committedVoterNumber, setCommittedVoterNumber] = useState<number | null>(null);
  /*
   * Whether the overlay has already had its moment. Without this, going back
   * to the comment step and committing again re-arms `justVoted` and the
   * "Vote recorded" beat replays for a vote that was recorded minutes ago
   * (review item 18c). A ref, not state: it is only consulted inside the
   * commit callback and never drives a render on its own.
   */
  const votedOverlayShown = useRef(false);
  /** The amount and the public-name choice, held by the flow so a trip back to
   *  the pledge step keeps them. */
  /*
   * Opened on a rung rather than on nothing. An empty ladder made every fan's first act
   * a decision about money before they had read what it buys; starting on one keeps the
   * step a choice they adjust. The figure comes from the SHOW's own presets through the
   * shared helper, so a nomination that configured its ladder never opens on a tile it
   * does not have.
   */
  const [pledgeAmount, setPledgeAmount] = useState<number | null>(() =>
    openingPledgeAmountCents(initialShow?.pledgeAmounts ?? null)
  );
  const [pledgeIsPublic, setPledgeIsPublic] = useState(true);
  /*
   * Who is pledging, when we hold no identity of our own (AR-1). Held HERE rather than
   * inside the step for the same reason the amount is: the step unmounts on a trip
   * through the stepper, and a name that vanishes on the way back is worse than no
   * fields at all.
   */
  const [pledgeIdentity, setPledgeIdentity] = useState<PledgeIdentityFields>({
    firstName: "",
    lastName: "",
    email: "",
  });
  /*
   * The boost takeover's own amount, public choice and typed identity (t123).
   * Held by the flow, not the step, for the same reason the pledge's are: the
   * step unmounts on a trip through the stepper.
   */
  const [boostAmount, setBoostAmount] = useState<number | null>(OPENING_BOOST_AMOUNT_CENTS);
  const [boostIsPublic, setBoostIsPublic] = useState(true);
  const [boostIdentity, setBoostIdentity] = useState<PledgeIdentityFields>({
    firstName: "",
    lastName: "",
    email: "",
  });
  const pledgeOtp = useOtpVerification({
    email: pledgeIdentity.email.trim().toLowerCase(),
    userMetadata: {
      first_name: pledgeIdentity.firstName.trim(),
      last_name: pledgeIdentity.lastName.trim(),
    },
  });
  /*
   * SPANS THE WHOLE SUBMITTED-CODE WINDOW, not just `pledgeOtp.isLoading`.
   *
   * Submitting the code runs TWO sequential awaits: `verifyOtp`, then (when this
   * pledge owes a vote) `voteFirst.ensure`. `verifyOtp`'s own `authenticate()` call
   * mints the session that `pledgeNeedsVerifiedIdentity` (below) reads, so it can flip
   * to `false` the instant `verifyOtp` resolves — a render before the code has even
   * reached `voteFirst.ensure`. Without this flag that render finds BOTH `verification`
   * and `identity` null (their conditions both key on `pledgeNeedsVerifiedIdentity`) and
   * falls through to the plain amount card with the newly-known identity printed on it,
   * then a SECOND render shows the same card mid-vote-write (`voteFirst.working`, which
   * has no loading screen of its own) — a real "select an amount" step flashing between
   * two "Registering your pledge" screens that otherwise bookend it cleanly.
   *
   * Set the instant the code is submitted, cleared only in the `finally` that also
   * calls `go("pay")` (or fails) — so the render where `step` actually leaves
   * `"pledge"` is the same render where this goes false, and the gap is never drawn.
   */
  const [pledgeVerifying, setPledgeVerifying] = useState(false);
  /*
   * The name the rally step's pledge card prints. Derived from the SAME two
   * inputs the vote's public listing is — what was typed, else the signed-in
   * identity, and the one public-name toggle — so the card cannot credit
   * someone the nomination lists differently. Null when the fan chose not to be
   * named, and the card then carries no name at all.
   */
  const backerCardName = useBackerCardName(
    hasBoostStep ? boostIdentity : pledgeIdentity,
    hasBoostStep ? boostIsPublic : pledgeIsPublic
  );

  /*
   * Where a committed vote lands. Only the full journey's Comment step commits a vote
   * now: the pledge entry's rail no longer contains it (AR-1 removed the routing), and
   * its own vote is written by the pledge step's submission instead.
   */
  const postVoteStep: Step = "rally";

  /*
   * The OAuth round trip's other half. X/Google sign-in reloads the page, so
   * everything in memory died; if a non-expired pending record exists, the
   * pair and comment are restored and the commit re-armed — the identity from
   * the fresh sign-in is already present, so the replay effect fires at once
   * and the fan lands on the rally step instead of starting over (review
   * item 17).
   *
   * PEEK, NOT TAKE: the record survives being read. It is only cleared once
   * the vote it describes actually commits (see the `onCommitted` handler
   * below) — clearing on read left a window where ANY remount between "the
   * record was seen" and "the vote committed" (a slow network, an unrelated
   * component tripping React's error boundary, anything that tears the tree
   * down and rebuilds it) found nothing on the second mount and stranded the
   * fan on a blank picker with no way back to what they had already built.
   * `pendingFlowKeyRef` remembers which pair the peeked record was FOR, so
   * the clear in `onCommitted` only fires for the vote that record was
   * actually protecting.
   *
   * VOTE-WRITING ENTRIES ONLY: the record re-arms the VOTE commit, so the full
   * journey and a card's quick vote may consume one, and a voice or rally entry
   * must never — replaying a saved comment through those would turn it into a
   * fresh vote nobody asked for. The record names its own door (pendingFlow.ts)
   * and one written by the other is refused rather than reinterpreted.
   *
   * TWO GUARDS BEYOND "is there a record", both closing the same hijack: a
   * fan pairs on one surface, the OAuth redirect works but the commit fails
   * (network, a 500, needs-review), and the record survives by design (see
   * pendingFlow.ts). Within the 10-minute window they open an UNRELATED
   * seeded flow elsewhere — a podcast page's "Nominate a Guest", a speaker
   * page's "Vote for X" — and without these checks the leftover pair would
   * silently overwrite the one that surface just seeded, with no user action
   * asking for that.
   *
   * (1) NEVER RESTORE OVER A SEEDED OPEN. `openedWith` is fixed at mount
   * (the flow's own open-time snapshot), so this is "did THIS instance start
   * with a pair already filled in", not the live, swappable `speaker`/`show`
   * state. A seeded flow re-derives its seeded side from `initialSpeaker`/
   * `initialShow` on every mount regardless, so nothing is lost there — what
   * this trades away is restoring a fan's OWN typed comment + the OTHER side
   * they picked on a seeded flow specifically, which is the accepted cost of
   * closing the hijack.
   *
   * (2) SURFACE-MATCHED. Restoring is safe on the exact page the record was
   * written from (that page reloaded, its own state came back) and unsafe
   * anywhere else — an unseeded "Start a Nomination" on some OTHER page must
   * not resurrect a pair abandoned on a different one.
   *
   * (1) HAS ONE EXCEPTION, ADDED WITH THE QUICK ENTRY, and it is the case the
   * guard was never aimed at. A card's Vote button ALWAYS opens seeded — the pair
   * is the card the fan pressed — so a flat "never restore over a seed" would mean
   * a card vote could never resume after an OAuth round trip at all. What (1)
   * actually protects against is a leftover pair OVERWRITING a different seeded
   * one; when the record is about the very pair this instance is locked to, there
   * is nothing to overwrite. Its subject is unchanged and only the fan's own
   * comment and the re-armed commit come back. So a seeded open restores only on
   * `recordMatchesPair`, which needs the WHOLE pair: a half-seeded flow (a podcast
   * page seeding the show alone) still refuses, because its empty side is exactly
   * what a leftover record would fill in unasked.
   */
  const restoredRef = useRef(false);
  const pendingFlowKeyRef = useRef<{ speakerKey: string; showSlug: string } | null>(null);
  useEffect(() => {
    if (restoredRef.current) return;
    if (flowEntry.kind !== "nominate" && flowEntry.kind !== "quick") return;
    restoredRef.current = true;
    const record = peekPendingFlow();
    if (!record) return;
    if (record.entry !== flowEntry.kind) return;
    if (typeof window !== "undefined" && record.path !== window.location.pathname) return;
    // Seeded opens restore only their OWN pair; see (1) above.
    if (
      (openedWith.speaker || openedWith.show) &&
      !recordMatchesPair(record, openedWith.speaker, openedWith.show)
    ) {
      return;
    }
    pendingFlowKeyRef.current = { speakerKey: record.speaker.key, showSlug: record.show.slug };
    setSpeaker(speakerFromRecord(record));
    setShow(showFromRecord(record));
    setComment(record.comment);
    go("comment");
    resume(record.comment);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = useCallback((next: Step) => {
    setStep(next);
    setReached((r) => (STEPS.indexOf(next) > STEPS.indexOf(r) ? next : r));
  }, []);

  const reset = useCallback(() => {
    setStep(entryStep);
    setReached(entryStep);
    // Back to the state the flow OPENED in, not to empty. Someone who came
    // from a podcast page and hits Start over is re-picking the guest, not
    // throwing away the room they arrived from.
    setSpeaker(initialSpeaker);
    setShow(initialShow);
    setComment("");
    setVoiceRecording(null);
    setMessageEdit(null);
    setJustVoted(false);
    // A fresh run has no committed row yet, so it carries no ?ref= either.
    setCommittedInviteCode(null);
    setCommittedVoterNumber(null);
    setJustBoosted(null);
    pledgeOtp.resetOtpState();
    setPledgeVerifying(false);
    // A fresh flow earns a fresh overlay: the guard only suppresses replays
    // within the run it belongs to.
    votedOverlayShown.current = false;
  }, [entryStep, initialSpeaker, initialShow, pledgeOtp]);

  const clear = useCallback((side: Side) => {
    if (side === "speaker") setSpeaker(null);
    else setShow(null);
    setMessageEdit(null);
  }, []);

  const pickSpeaker = useCallback((next: Speaker) => {
    setSpeaker(next);
    setMessageEdit(null);
  }, []);

  const pickShow = useCallback((next: Show) => {
    setShow(next);
    setMessageEdit(null);
  }, []);

  /*
   * The empty sockets' rotation (the same one the landing hero shows): famous
   * people on their real nominations. Its "Vote now" takes that pair as the
   * fan's picks and moves straight on to Comment, where the vote is written,
   * the same place the hero's lands. Fetched only while the picker is up.
   */
  const { data: teaserNominations } = useTeaserNominations(step === "vote");
  const teaserPairs = useMemo(() => toTeaserPairs(teaserNominations), [teaserNominations]);
  const voteTeaser = useCallback(
    (pair: TeaserPair) => {
      const picks = pair.nomination ? teaserPicks(pair.nomination) : null;
      if (!picks) return;
      setSpeaker(picks.speaker);
      setShow(picks.show);
      setMessageEdit(null);
      go("comment");
    },
    [go]
  );
  const teaser = useMemo(
    () => (teaserPairs.length > 0 ? { pairs: teaserPairs, onVote: voteTeaser } : undefined),
    [teaserPairs, voteTeaser]
  );

  /*
   * Catalyst research fires when this fan commits a vote, or when the share step
   * opens (share-only, pledge and boost entries reach it without this commit). Keyed
   * per pairing inside the hook, so re-picking never re-fires for the old pair.
   */
  const [voteCommitted, setVoteCommitted] = useState(false);
  useEffect(() => setVoteCommitted(false), [speaker?.key, show?.slug]);

  const { commit, status: commitStatus, needsAuth, cancelAuth, pendingComment, resume } = useVoteCommit({
    speaker,
    show,
    onCommitted: (result) => {
      setVoteCommitted(true);
      setReached(postVoteStep);
      if (result.signature?.invite_code) setCommittedInviteCode(result.signature.invite_code);
      if (result.signature?.signature_number) setCommittedVoterNumber(result.signature.signature_number);
      // The commit only runs with both sides present, so the assertion holds.
      if (speaker && show) onVoteCommitted?.(speaker, show, result.signature);
      /*
       * The record this restore was protecting has done its job — clear it,
       * once this instance genuinely restored one AND the CURRENTLY STORED
       * record is still the one it read (not something a different tab or a
       * fresh onBeforeOAuthRedirect wrote over it in the meantime).
       *
       * MATCHES EITHER THE COMMITTED PAIR OR THE RESTORED ONE, not only the
       * committed pair. The earlier version compared the committed pair
       * alone, so a fan who RESTORED, then went back and re-picked a
       * DIFFERENT pairing before committing, left the original record
       * uncleared — surviving to hijack a later, unrelated seeded open. The
       * restored pair is what this record actually protects; a commit for
       * some other pair reached that outcome BECAUSE the restore succeeded,
       * so the record's job is done in both cases.
       */
      if (pendingFlowKeyRef.current) {
        const stored = peekPendingFlow();
        const matchesCommitted = Boolean(
          speaker &&
            show &&
            stored &&
            stored.speaker.key === speaker.key &&
            stored.show.slug === show.slug
        );
        const matchesRestored = Boolean(
          stored &&
            stored.speaker.key === pendingFlowKeyRef.current.speakerKey &&
            stored.show.slug === pendingFlowKeyRef.current.showSlug
        );
        if (matchesCommitted || matchesRestored) {
          clearPendingFlow();
        }
        pendingFlowKeyRef.current = null;
      }
      if (votedOverlayShown.current) {
        // A repeat commit (back to Comment, Continue again) moves straight
        // on: the recorded-vote moment already happened and must not replay.
        go(postVoteStep);
      } else {
        setJustVoted(true);
      }
    },
  });

  /*
   * The pledge. Armed only on the pay step, so nothing is prepared — and no
   * SetupIntent is created — until the fan has chosen an amount and continued.
   */
  const pledgeCommit = usePledgeCommit({
    speaker,
    show,
    armed: hasPledgeStep && step === "pay",
    amountCents: pledgeAmount,
    isPublic: pledgeIsPublic,
    surface,
    recordLocalPledge,
    onConfirmed: (committed) => {
      onPledgeCommitted?.(committed);
      if (!speaker || !show) {
        // Cannot happen (the commit only arms with both sides present), but a
        // celebration that cannot render must never eat the rally handoff.
        go("rally");
        return;
      }
      // The celebration owns the handoff to rally: the fan just put capital
      // down, and that moment gets more than an instant step change.
      setJustPledged(committed.total_amount_cents ?? pledgeAmount ?? 0);
    },
  });

  /*
   * ONE CONTINUOUS "Registering your pledge" MOMENT, not two.
   *
   * `PledgeRegistering`'s own docblock says the two sequential server calls it
   * covers -- the OTP + vote write, then the prepare call that mints the
   * SetupIntent -- are meant to be "the same panel ... so a fan who came through
   * the OTP sees one continuous moment rather than two different ones". That
   * intent was broken by WHERE it rendered: once inside `PledgeAmountStep`'s own
   * early return, again inside `PledgePayStep`'s. Crossing from "pledge" to "pay"
   * unmounts the first component and mounts the second, so the "one panel" was
   * actually two separate `<PledgeRegistering>` mounts back to back -- its
   * rotating line restarting at 0 and its entrance animation replaying, which is
   * the flicker.
   *
   * This flag spans BOTH legs so exactly one instance, rendered once below in
   * the step switch, can cover the whole window. `PledgeAmountStep` and
   * `PledgePayStep` stop rendering entirely while it is true, so their own
   * (still-real, still independently tested) registering branches are never
   * what a fan actually sees crossing the step boundary.
   */
  const pledgeRegistering =
    hasPledgeStep && (pledgeVerifying || (step === "pay" && pledgeCommit.preparing));

  /*
   * The identity mint (AR-1): the vote the pledge is keyed to, written at Continue.
   *
   * It runs BEFORE the pay step arms the prepare call, because that call is
   * authenticated and the server's own has-voted gate stands in front of it. So the
   * order is identity, vote, prepare, consent, card — and the vote's failure fails the
   * transition rather than being carried past as a side effect.
   */
  const voteFirst = usePledgeVoteFirst({
    speaker,
    show,
    isPublic: pledgeIsPublic,
    /* The hook reads whether a signature already exists, so it is armed on the same
       condition as the rest of the pledge machinery rather than on every journey. */
    enabled: hasPledgeStep,
    onVoted: (votedSpeaker, votedShow) => onVoteCommitted?.(votedSpeaker, votedShow),
  });

  /*
   * Once the vote is written the step stops claiming it is about to write one, and the
   * public-name choice FREEZES.
   *
   * Both follow from the same fact: the two writes happen at different moments and the
   * signature endpoint answers an existing signature with a 409 WITHOUT updating its
   * listing. So a fan who stepped back from Pay and flipped the toggle would leave the
   * vote listed one way and the pledge the other, which is the disagreement one toggle
   * exists to prevent.
   */
  const pledgeVoteWritten = voteFirst.status === "done";
  const pledgeCastsItsVote = pledgeOwesVote && !pledgeVoteWritten;

  /*
   * ── THE BOOST TAKEOVER (t123) ─────────────────────────────────────────
   * The pledge machinery's blue twin, minus what a boost does not have. The
   * vote is written at Continue through `useBoostVoteFirst` (shallow identity,
   * no OTP — the ruling and its reason are on that hook), then Stripe's
   * embedded Checkout takes the money on the pay step, and the celebration
   * fires only once the webhook has written `paid`.
   */
  const boostVoteFirst = useBoostVoteFirst({
    speaker,
    show,
    isPublic: boostIsPublic,
    enabled: hasBoostStep,
    onVoted: (votedSpeaker, votedShow) => onVoteCommitted?.(votedSpeaker, votedShow),
  });
  const boostVoteWritten = boostVoteFirst.status === "done";
  const boostNeedsIdentity = hasBoostStep && boostVoteFirst.needsIdentity;
  const boostSignedInAs = useMemo(() => {
    if (!hasBoostStep || boostNeedsIdentity) return null;
    const known = boostVoteFirst.knownIdentity;
    if (!known?.email) return null;
    return { name: `${known.firstName} ${known.lastName}`.trim(), email: known.email };
  }, [hasBoostStep, boostNeedsIdentity, boostVoteFirst.knownIdentity]);
  const boostIdentityPrefilled = useRef(false);
  useEffect(() => {
    if (boostIdentityPrefilled.current) return;
    const known = boostVoteFirst.knownIdentity;
    if (!hasBoostStep || !known) return;
    boostIdentityPrefilled.current = true;
    setBoostIdentity((current) => ({
      firstName: current.firstName || known.firstName,
      lastName: current.lastName || known.lastName,
      email: current.email || known.email,
    }));
  }, [hasBoostStep, boostVoteFirst.knownIdentity]);

  /*
   * The name stored on the boost row (and printed on the board), as the fan is
   * listed publicly. Same derivation as the share card's name, so the row and
   * the card cannot credit two different people; null when they chose not to
   * be named, and the API then stores nothing.
   */
  const boostDisplayName = hasBoostStep ? backerCardName : null;

  const boostCommit = useBoostCommit({
    speaker,
    show,
    armed: hasBoostStep && step === "boostPay",
    amountCents: boostAmount,
    displayName: boostDisplayName,
    onConfirmed: (recorded) => {
      onBoostCommitted?.(recorded);
      if (!speaker || !show) {
        go("rally");
        return;
      }
      setJustBoosted(recorded.amountCents);
    },
  });

  /* The live boost board (total, count), through the same SWR hook the page's card uses. */
  const boostBoardRead = useNominationBoostSummary(
    hasBoostStep && show?.id ? show.id : undefined,
    hasBoostStep && speaker
      ? { nomineeProfileId: speaker.profileId ?? null, xHandle: speaker.handle ?? null }
      : undefined
  );
  const boostStats =
    hasBoostStep && boostBoardRead.summary
      ? {
          totalAmountCents: boostBoardRead.summary.total_amount_cents,
          boostCount: boostBoardRead.summary.boost_count,
        }
      : null;

  /*
   * VERIFIED IDENTITY IS ITS OWN PRECONDITION, not a consequence of owing a vote.
   *
   * The pledge route is `requireAuth: true` and refuses a legacy shallow session with
   * `401 verified account required`. An EXISTING voter can hold one of those: they owe no
   * vote, so gating the OTP on `pledgeCastsItsVote` skipped verification entirely and
   * walked them into that refusal after they had chosen an amount. The two questions are
   * separate — "has this fan voted" and "can this fan own money" — and only the second
   * one decides whether the step verifies an email.
   */
  const pledgeNeedsVerifiedIdentity = hasPledgeStep && voteFirst.needsIdentity;

  /*
   * WHAT A SIGNED-IN FAN GETS INSTEAD, and it is one line rather than a form.
   *
   * The step asked everyone for three fields and a six-digit code, because the question it
   * asked was "is this session's Supabase id in localStorage" rather than "is anyone signed
   * in". A fan already listed as a voter on the nomination they were pledging to was being
   * emailed a code to prove the address they were signed in with. `needsIdentity` answers
   * the right question now (see `pledgeNeedsIdentity`), and this is the other half: the
   * identity that WILL be used, stated, so replacing the fields does not also remove the
   * fan's only way to see which account is about to own the pledge.
   */
  const pledgeSignedInAs = useMemo(() => {
    if (!hasPledgeStep || pledgeNeedsVerifiedIdentity) return null;
    const known = voteFirst.knownIdentity;
    if (!known?.email) return null;
    return {
      name: `${known.firstName} ${known.lastName}`.trim(),
      email: known.email,
    };
  }, [hasPledgeStep, pledgeNeedsVerifiedIdentity, voteFirst.knownIdentity]);

  /*
   * Open the fields with what we already hold, ONCE.
   *
   * A shallow session knows this fan's name and email from their vote; making them
   * retype it to receive a code at that same address is friction with no purpose. The
   * latch is what keeps it a prefill rather than a binding: a fan who clears or corrects
   * a field keeps their edit, including on the re-render that follows the auth read.
   */
  const identityPrefilled = useRef(false);
  useEffect(() => {
    if (identityPrefilled.current) return;
    const known = voteFirst.knownIdentity;
    if (!hasPledgeStep || !known) return;
    identityPrefilled.current = true;
    setPledgeIdentity((current) => ({
      firstName: current.firstName || known.firstName,
      lastName: current.lastName || known.lastName,
      email: current.email || known.email,
    }));
  }, [hasPledgeStep, voteFirst.knownIdentity]);

  /*
   * The nomination's live pledge board (AR-3), read through the SAME hook the page's
   * Pledges section uses. One hook means one TanStack key, so the takeover opening over
   * that section costs no second request and the two surfaces cannot state different
   * totals for the same nomination.
   */
  const pledgeBoardReady = Boolean(hasPledgeStep && show?.id && speaker?.profileId);
  const pledgeBoard = useNominationPledgeData({
    podcastId: show?.id ?? null,
    nomineeProfileId: speaker?.profileId ?? null,
    enabled: pledgeBoardReady,
  });
  /*
   * NULL UNTIL THE READ ANSWERS. The hook returns a zeroed PledgeStats before it has
   * data and when it fails, and a zero reaching the amount step's lead makes it claim
   * that this fan's is the first pledge on a nomination that may have a full board.
   */
  const pledgeStats = takeoverPledgeStats({
    ready: pledgeBoardReady,
    isLoading: pledgeBoard.isLoading,
    isError: pledgeBoard.isError,
    stats: pledgeBoard.stats,
  });

  /*
   * Once the card is saved the rail locks entirely. Round 8's rule, and the reason
   * is consent v2: re-opening the pledge step would offer to change an amount that
   * is inside a hashed preimage the fan has already affirmed.
   */
  const pledgeCardSaved =
    pledgeCommit.status === "confirming" || pledgeCommit.status === "confirmed";
  const boostInFlight = boostCommit.status === "confirming";
  const railLocked = pledgeCardSaved || pledgeCommit.submitting || boostInFlight;

  /*
   * The shell owns Escape and the backdrop; it cannot know that a submission is in
   * flight. A keystroke must not abandon a confirmed SetupIntent (S2).
   */
  useEffect(() => {
    onInterruptibleChange?.(
      !(pledgeCommit.submitting || pledgeCommit.status === "confirming" || boostInFlight)
    );
  }, [onInterruptibleChange, pledgeCommit.submitting, pledgeCommit.status, boostInFlight]);

  /*
   * The Elements provider is mounted HERE, keyed on the client secret alone, so
   * every other re-render of the pay step leaves it alone. Re-running its mount
   * strands the live PaymentElement and Stripe then refuses the confirm with
   * "elements should have a mounted Payment Element".
   */
  const elementsOptions = useMemo(
    () =>
      pledgeCommit.intent
        ? {
            clientSecret: pledgeCommit.intent.client_secret,
            appearance: {
              /*
               * Follows the app's theme. The flow used to be paper in both themes
               * and this block said so; it themes now, so a `stripe`-themed card
               * form would be the one white panel on a dark takeover.
               *
               * `flowIsDark` is mount-gated, and that matters here for the usual
               * reason (next-themes only knows the real theme after mount, so a
               * render-time read mismatches the server's) plus a specific one:
               * <Elements> is mounted only once `pledgeCommit.intent` exists,
               * which is after a POST, so the flag has long settled and Stripe
               * never sees the appearance change under it. React Stripe applies
               * a changed `appearance` through `elements.update()` rather than
               * remounting, so even if it did, the live PaymentElement survives.
               */
              theme: flowIsDark ? ("night" as const) : ("stripe" as const),
              variables: {
                colorPrimary: "#826bff",
                colorText: flowIsDark ? "#f1ecf7" : "#251633",
                colorDanger: flowIsDark ? "#ff9c93" : "#8f2323",
                fontFamily: "Author, Inter, system-ui, sans-serif",
                borderRadius: "12px",
              },
            },
          }
        : null,
    [pledgeCommit.intent, flowIsDark]
  );

  /**
   * Where the comment step hands over on an already-voted entry.
   *
   * The voice entry has always gone straight to Rally. The page's own vote
   * (item 23's order) goes Comment → Pledge → Rally, so the next step is read
   * off the rail rather than named twice.
   */
  const afterComment: Step = hasPledgeStep && attachesToExistingVote ? "pledge" : "rally";

  /**
   * The comment step BOTH takeovers earn (2026-08-19 founder round).
   *
   * Charted unconditionally by `railFor` for a pledge or a boost entry, and armed
   * here so the signature lookup is in flight from mount rather than starting when
   * the celebration ends. It costs no extra request: the same SWR key
   * `usePledgeVoteFirst` / `useBoostVoteFirst` build, so they dedupe.
   *
   * A FAN WHO ALREADY HAS A COMMENT IS NOT SKIPPED, they are shown it. That is the
   * founder's revision, and it is why this reuses `useVoiceCommit` rather than
   * anything new: that hook already prefills from the existing comment, PUTs an
   * edit onto the same signature, and treats an unchanged or empty box as a
   * navigation rather than a deletion. Never a duplicate, never an empty saved
   * over words that exist.
   */
  const hasBackingComment = rail.includes("backingComment");

  const voice = useVoiceCommit({
    speaker,
    show,
    enabled: readsExistingComment || hasBackingComment,
    onSaved: (saved) => {
      onVoiceSaved?.(saved);
      /*
       * The backing step's only way forward is Rally. Read off the step the fan is
       * standing on rather than off the entry, because one hook now serves both
       * callers and they hand over to different places.
       */
      go(step === "backingComment" ? "rally" : afterComment);
    },
  });
  const voiceBusy =
    voice.status === "saving" || voice.status === "uploading" || voice.status === "processing";
  /*
   * Prefill with what they said before, once the signature read lands — the
   * voice entry is as much "edit my comment" as "add one", and an empty box
   * over an existing comment invites accidentally blanking it. Never
   * overwrites something they have started typing.
   */
  const [prefilled, setPrefilled] = useState(false);
  if (
    (readsExistingComment || hasBackingComment) &&
    !prefilled &&
    voice.existingComment &&
    comment === ""
  ) {
    setComment(voice.existingComment);
    setPrefilled(true);
  }

  /*
   * Same hook PairStage calls, so TanStack serves both from one request and the
   * two surfaces cannot state different counts for the same pair.
   */
  const pairQuery = usePairStatus(speaker, show);
  const pairStatus = resolvedPairStatus(speaker, show, pairQuery);
  const payoff = speaker && show ? payoffFromStatus(speaker, show, pairStatus) : null;
  /*
   * The nomination's key catalysts, offered as tag pills in the rally step's
   * Customize panel — for EVERY route into that step (vote, pledge, boost,
   * rally entries alike), which is why the query lives here beside the pair
   * status rather than in one entry's branch.
   */
  const researchStartedAt = useCatalystResearch(speaker, show, voteCommitted || step === "rally");
  const { catalysts: rallyCatalysts, researching: rallyCatalystsResearching } = useNominationCatalysts(
    speaker,
    show,
    researchStartedAt,
  );
  /*
   * The nomination's own curated cards (the ones already on this page's hero
   * carousel), for the same reason and at the same level as the catalysts:
   * every route into the rally step gets them, and they are cached by the
   * time the step mounts.
   */
  const rallyCustomCards = useNominationCustomCards(speaker, show);
  /*
   * Indexed through `railStepFor`, so the pay step reads as its Pledge entry
   * rather than as -1 (item 23: one Pledge entry, from the amount through the
   * card form).
   */
  const railIndex = step === "done" ? rail.length : rail.indexOf(railStepFor(step));
  const reachedRailIndex = rail.indexOf(railStepFor(reached));
  const reachedIndex = reachedRailIndex === -1 ? rail.length : reachedRailIndex;
  /*
   * A locked entry cannot walk back past the step it opened on: its earlier
   * entries are history (the vote it already cast), and there is no pair stage
   * behind them to render.
   */
  const entryRailIndex = locked ? Math.max(rail.indexOf(railStepFor(entryStep)), 0) : 0;

  const voiceAuthOpen = attachesToExistingVote && voice.needsAuth;

  return (
    <div className={s.root} data-nominate-root>
      {/*
       * Step changes announced, not just drawn (S2). A staged flow moves a screen
       * reader's focus nowhere by itself, so without this the fan is told nothing
       * when Continue advances the journey.
       */}
      <p className={s.pledgeLive} role="status" aria-live="polite">
        {PLEDGE_TAKEOVER_LINES.stepAnnouncement(
          Math.max(railIndex, 0) + 1,
          rail.length,
          STEP_LABELS[railStepFor(step)]
        )}
      </p>

      <header className={inModal ? `${s.topBar} ${s.topBarModal}` : s.topBar}>
        {/*
         * No wordmark in the modal: the app's own chrome is already behind it,
         * and a second dLogos wordmark inside a dialog reads as a nested site.
         * The spacer only balances the flex row for the flanks; the progress
         * rail itself is absolutely centred by the stylesheet, because flex
         * space-between can never centre the middle child while the flanks
         * differ in width (and the modal's close-X padding made that visible).
         */}
        {inModal ? (
          <span aria-hidden="true" />
        ) : (
          <span className={s.wordmark}>
            dLogos<span className={s.wordmarkDot}>.</span>
          </span>
        )}

        {/* A one-step entry has no journey to chart; a rail of one pip would
            just be furniture. */}
        {rail.length > 1 ? (
          <nav className={s.progressRail} aria-label="Progress">
            {rail.map((id, i) => {
              const state =
                i < railIndex ? s.progressStepDone : i === railIndex ? s.progressStepOn : "";
              /*
               * A step is navigable once it has been reached, and only then:
               * jumping ahead to Rally before there is a pairing would land on
               * a step whose whole content is about a pairing that does not
               * exist. Going back is always safe, and the flow keeps every
               * answer, so returning costs nothing.
               */
              const navigable =
                !railLocked && i >= entryRailIndex && i <= reachedIndex && i !== railIndex;
              const body = (
                <>
                  <span className={s.progressPip} aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{STEP_LABELS[id]}</span>
                </>
              );
              return (
                <span key={id} style={{ display: "contents" }}>
                  {i > 0 ? <span className={s.progressDash} aria-hidden="true" /> : null}
                  {navigable ? (
                    <button
                      type="button"
                      className={`${s.progressStep} ${s.progressStepLink} ${state}`}
                      onClick={() => go(id)}
                      aria-label={`Go to ${STEP_LABELS[id]}`}
                    >
                      {body}
                    </button>
                  ) : (
                    <span
                      className={`${s.progressStep} ${state}`}
                      aria-current={i === railIndex ? "step" : undefined}
                    >
                      {body}
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        ) : (
          <span aria-hidden="true" />
        )}

        {/* Start over re-picks the pair, which a locked entry cannot do. */}
        {locked ? (
          <span aria-hidden="true" />
        ) : (
          <button
            type="button"
            className={`${s.btnGhost} ${s.resetBtn}`}
            onClick={reset}
            aria-label="Reset"
          >
            <RotateCcw size={15} aria-hidden="true" />
            {/* Hidden below 520px (see nominate.module.css) so the button stays
                narrow enough for its flank column not to outgrow the rail's. */}
            <span className={s.resetLabel}>Reset</span>
          </button>
        )}
      </header>

      {justPledged !== null && speaker && show ? (
        <PledgeCelebration
          amountCents={justPledged}
          speaker={speaker}
          show={show}
          /*
           * Where the moment hands over: the Comment step this rail charts, or
           * Rally when it charts none. Read off the RAIL rather than off the entry
           * so the handover can never disagree with the pips the fan just watched.
           */
          onDone={() => {
            setJustPledged(null);
            go(hasBackingComment ? "backingComment" : "rally");
          }}
        />
      ) : justBoosted !== null && speaker && show ? (
        <BoostCelebration
          amountCents={justBoosted}
          speaker={speaker}
          show={show}
          /* The boost twin, same rule. */
          onDone={() => {
            setJustBoosted(null);
            go(hasBackingComment ? "backingComment" : "rally");
          }}
        />
      ) : justVoted && speaker && show && payoff ? (
        <VotedOverlay
          speaker={speaker}
          show={show}
          payoff={payoff}
          onDone={() => {
            // Marked on dismiss — button or the auto-dismiss timer, both land
            // here — so back-and-forward navigation can never re-mount it.
            votedOverlayShown.current = true;
            setJustVoted(false);
            go(postVoteStep);
          }}
        />
      ) : step === "vote" || !speaker || !show || !payoff ? (
        <PairStage
          speaker={speaker}
          show={show}
          onPickSpeaker={pickSpeaker}
          onPickShow={pickShow}
          onClear={clear}
          onContinue={() => go("comment")}
          teaser={teaser}
        />
      ) : step === "comment" ? (
        attachesToExistingVote ? (
          <CommentStep
            speaker={speaker}
            show={show}
            payoff={payoff}
            comment={comment}
            onComment={setComment}
            onContinue={() => void voice.commit(comment, voiceRecording)}
            committing={voiceBusy}
            busyLabel={
              voice.status === "uploading"
                ? "Uploading your recording"
                : voice.status === "processing"
                  ? "Processing your recording"
                  : "Saving your voice"
            }
            onBack={() => undefined}
            hideBack
            variant="voice"
            initialMode={
              flowEntry.kind === "voice" && flowEntry.lockedView === "record" ? "record" : "write"
            }
            recorder={
              <VoiceRecordPanel
                onRecordingChange={setVoiceRecording}
                onTranscript={(transcript) => {
                  // The spoken words become the written ones, same as the
                  // engage step — but never over something already typed.
                  setComment((current) => (current.trim() === "" ? transcript : current));
                }}
              />
            }
            hasRecording={voiceRecording !== null}
          />
        ) : (
          <CommentStep
            speaker={speaker}
            show={show}
            payoff={payoff}
            comment={comment}
            onComment={setComment}
            onContinue={() => void commit(comment)}
            committing={commitStatus === "committing"}
            /*
             * Back reaches the pair stage, which a locked entry does not have: the
             * quick entry's pair is the card the fan pressed, so there is nothing
             * behind this step and offering a door to it would land them on a picker
             * for a choice they already made.
             */
            hideBack={locked}
            onBack={locked ? () => undefined : () => go("vote")}
          />
        )
      ) : pledgeRegistering ? (
        <div className={s.stepWrap}>
          <PairChip speaker={speaker} show={show} />
          <div className={s.stepCardPledge}>
            <PledgeRegistering speaker={speaker} show={show} />
          </div>
        </div>
      ) : step === "pledge" ? (
        <PledgeAmountStep
          speaker={speaker}
          show={show}
          beneficiaryState={pledgeCommit.beneficiaryState}
          /* The show\'s own page_config presets, filtered to the shared bounds. */
          configuredPresets={show.pledgeAmounts ?? null}
          amountCents={pledgeAmount}
          onAmount={setPledgeAmount}
          isPublic={pledgeIsPublic}
          onIsPublic={setPledgeIsPublic}
          stats={pledgeStats}
          /*
           * AR-1. The fields render whenever we hold no VERIFIED identity, whether or not
           * a vote is owed; the sentence beside the toggle renders only when continuing
           * writes a vote. The two conditions cross rather than nest — a signed-in fan
           * who has not voted types nothing and still has a vote cast in their name, and
           * an existing voter on a shallow session types their details and casts nothing.
           */
          identity={
            pledgeNeedsVerifiedIdentity && !pledgeOtp.showOtpInput && !pledgeVerifying
              ? { fields: pledgeIdentity, onFields: setPledgeIdentity }
              : null
          }
          /* Mutually exclusive with `identity` by construction: it is null whenever
             verification is owed, so the step can never both ask and acknowledge. */
          signedInAs={pledgeSignedInAs}
          verification={
            pledgeOtp.showOtpInput || pledgeVerifying
              ? {
                  email: pledgeIdentity.email.trim().toLowerCase(),
                  isLoading: pledgeOtp.isLoading || pledgeVerifying,
                  /*
                   * Either failure this screen can now end on: the code itself, or the
                   * vote write that runs right after it succeeds. Both are surfaced here
                   * because the code has already been accepted at that point — falling
                   * through to a blank set of boxes with no error would be no clearer
                   * than the flash this fix removes.
                   */
                  error: pledgeOtp.error ?? voteFirst.message,
                  onComplete: (code) => {
                    void (async () => {
                      /*
                       * Held true across BOTH awaits below — see the declaration for why
                       * `pledgeOtp.isLoading` alone leaves a gap once `verifyOtp` mints the
                       * session `pledgeNeedsVerifiedIdentity` reads.
                       */
                      setPledgeVerifying(true);
                      try {
                        const verified = await pledgeOtp.verifyOtp(code);
                        if (!verified || "error" in verified) return;
                        /*
                         * The code itself is what links this Supabase user to the profile
                         * (`verifyOtp` -> DEEP_LOGIN_EMAIL), so an existing voter is
                         * already everything the pay step needs. Writing a signature for
                         * them anyway would be a second, pointless mutation against a row
                         * whose listing the endpoint will not update.
                         */
                        if (pledgeOwesVote && !pledgeVoteWritten) {
                          const voted = await voteFirst.ensure(pledgeIdentity, {
                            verifiedIdentity: true,
                          });
                          if (!voted) return;
                        }
                        pledgeOtp.resetOtpState();
                        go("pay");
                      } finally {
                        setPledgeVerifying(false);
                      }
                    })();
                  },
                  onBack: pledgeOtp.resetOtpState,
                }
              : null
          }
          castsVote={pledgeCastsItsVote}
          publicChoiceLocked={pledgeVoteWritten}
          committing={voteFirst.working || pledgeOtp.isLoading || pledgeVerifying}
          commitError={pledgeOtp.error ?? voteFirst.message}
          /*
           * THE VOTE IS CREATED HERE, before the pay step arms the prepare call. Its
           * failure holds the fan on this step with a sentence rather than advancing
           * them to a payment form the server would refuse.
           */
          onContinue={() => {
            void (async () => {
              /*
               * Verification comes first and is unconditional, because the pay step's
               * prepare call is authenticated and refuses a shallow session outright.
               * Only after it does the question of a vote arise.
               */
              if (pledgeNeedsVerifiedIdentity) {
                await pledgeOtp.requestOtp();
                return;
              }
              if (pledgeOwesVote && !pledgeVoteWritten) {
                const voted = await voteFirst.ensure(null);
                if (!voted) return;
              }
              go("pay");
            })();
          }}
          /*
           * Leaving without pledging hands back to the surface that opened the
           * takeover, or falls through to the share step on a page mount. It is
           * never a dead end: a fan who came to pledge and changed their mind has
           * still voted, and sharing is the thing left to do.
           */
          onExit={() => {
            /*
             * A voted entry always continues to Rally. That fan came in through a
             * VOTE, not through a pledge, so declining the money step is a step
             * forward in their journey rather than the end of it — closing the
             * flow here would drop the share step they were on their way to.
             */
            if (flowEntry.kind === "voted") {
              go("rally");
              return;
            }
            if (onRequestClose) onRequestClose();
            else go("rally");
          }}
        />
      ) : step === "pay" ? (
        <PledgePayStep
          speaker={speaker}
          show={show}
          beneficiary={pledgeCommit.beneficiary}
          amountCents={pledgeAmount ?? 0}
          consentText={pledgeCommit.consentText}
          expiresAt={pledgeCommit.expiresAt}
          preparing={pledgeCommit.preparing}
          prepared={pledgeCommit.prepared}
          error={pledgeCommit.error}
          paymentSlot={
            /*
             * Three states, and the middle one is the defect this phase fixes: the
             * card is saved and the confirmation has not landed. It is reported as
             * still recording, with no submit button to press again.
             */
            pledgeCommit.status === "confirming" ? (
              <PledgeNotice
                title={PLEDGE_TAKEOVER_COPY.confirmingTitle}
                body={pledgeCommit.message ?? PLEDGE_TAKEOVER_COPY.confirmingBody}
                testId="pledge-confirming"
                action={
                  <button type="button" className={s.btnSecondary} onClick={() => go("rally")}>
                    {PLEDGE_TAKEOVER_COPY.confirmingAction}
                  </button>
                }
              />
            ) : pledgeCommit.status === "unavailable" ? (
              /*
               * The state P5 actually ships in, and every OTHER prepare refusal too:
               * the kill-switch, the vote gate, pledging closed for this nomination, a
               * nominee the server could not resolve. So there is NO title — the
               * server\'s own sentence leads, because a fixed one contradicted it. The
               * fallback body is used only when a refusal arrived with no sentence.
               */
              <PledgeNotice
                body={pledgeCommit.message ?? PLEDGE_TAKEOVER_COPY.refusedBody}
                tone="warn"
                testId="pledge-refused"
                action={
                  <>
                    {/*
                     * A6. A refusal used to be a dead end: the only control was
                     * "Rally support instead", so a transport failure — a 500, a
                     * dropped connection, a rate limit — ended the fan's pledge
                     * for good even though nothing about it had actually been
                     * refused. `retry` re-runs the prepare with the SAME attempt
                     * key, so asking again is idempotent rather than a second
                     * reservation.
                     */}
                    <button
                      type="button"
                      className={s.btnSecondary}
                      onClick={pledgeCommit.retry}
                      data-testid="pledge-retry"
                    >
                      {PLEDGE_TAKEOVER_COPY.refusedRetry}
                    </button>
                    <button type="button" className={s.btnSecondary} onClick={() => go("rally")}>
                      {PLEDGE_TAKEOVER_COPY.refusedAction}
                    </button>
                  </>
                }
              />
            ) : elementsOptions ? (
              <Elements stripe={getStripe()} options={elementsOptions}>
                <PledgePaymentForm
                  consentText={pledgeCommit.consentText}
                  submitting={pledgeCommit.submitting}
                  canSubmit={pledgeCommit.canSubmit}
                  onSubmit={(confirmSetup) => void pledgeCommit.submit(confirmSetup)}
                  onBack={() => go("pledge")}
                />
              </Elements>
            ) : null
          }
        />
      ) : step === "backingComment" ? (
        /*
         * THE SAME STEP THE VOICE ENTRY RENDERS, against the same signature and
         * through the same commit. What differs is one lead sentence and where
         * Continue lands; a second comment component for the same act would be a
         * second place for the copy and the write to drift apart.
         *
         * An existing comment arrives PRE-FILLED (the prefill above covers this
         * step too) and saving PUTs the edit onto that same row. "Skip for now"
         * writes nothing at all, so it cannot blank words that already exist.
         *
         * Back is hidden on purpose: the step behind this one is the payment form
         * for money that has already moved, and a door back to it is a door to
         * nothing a fan can do. Skipping is the way past, and it is right there in
         * the step's own actions.
         */
        <CommentStep
          speaker={speaker}
          show={show}
          payoff={payoff}
          comment={comment}
          onComment={setComment}
          onContinue={() => void voice.commit(comment, voiceRecording)}
          committing={voiceBusy}
          busyLabel={
            voice.status === "uploading"
              ? "Uploading your recording"
              : voice.status === "processing"
                ? "Processing your recording"
                : "Saving your voice"
          }
          onBack={() => undefined}
          hideBack
          variant={hasBoostStep ? "boost" : "pledge"}
          recorder={
            <VoiceRecordPanel
              onRecordingChange={setVoiceRecording}
              onTranscript={(transcript) => {
                setComment((current) => (current.trim() === "" ? transcript : current));
              }}
            />
          }
          hasRecording={voiceRecording !== null}
        />
      ) : step === "boost" ? (
        <BoostAmountStep
          speaker={speaker}
          show={show}
          amountCents={boostAmount}
          onAmount={setBoostAmount}
          isPublic={boostIsPublic}
          onIsPublic={setBoostIsPublic}
          stats={boostStats}
          identity={
            boostNeedsIdentity ? { fields: boostIdentity, onFields: setBoostIdentity } : null
          }
          signedInAs={boostSignedInAs}
          castsVote={!boostVoteWritten && !boostVoteFirst.hasExistingVote}
          publicChoiceLocked={boostVoteWritten}
          committing={boostVoteFirst.working}
          commitError={boostVoteFirst.message}
          /*
           * THE VOTE IS CREATED HERE, before checkout mounts. A visitor with no
           * session mints a shallow identity from the typed fields inside
           * `ensure`; a signed-in fan passes null. Its failure holds the fan on
           * this step with a sentence rather than advancing them.
           */
          onContinue={() => {
            void (async () => {
              if (!boostVoteWritten) {
                const voted = await boostVoteFirst.ensure(boostNeedsIdentity ? boostIdentity : null);
                if (!voted) return;
              }
              go("boostPay");
            })();
          }}
          onExit={() => {
            if (onRequestClose) onRequestClose();
            else go("rally");
          }}
        />
      ) : step === "boostPay" ? (
        <BoostPayStep
          speaker={speaker}
          show={show}
          amountCents={boostAmount ?? 0}
          checkoutOptions={
            boostCommit.status === "unavailable" || boostCommit.status === "confirming" || boostCommit.status === "confirmed"
              ? null
              : boostCommit.checkoutOptions
          }
          status={boostCommit.status}
          error={boostCommit.error}
          onRetry={boostCommit.retry}
          onBack={() => go("boost")}
          onRally={() => go("rally")}
        />
      ) : step === "rally" ? (
        <RallyStep
          speaker={speaker}
          show={show}
          payoff={payoff}
          message={messageEdit}
          onMessage={setMessageEdit}
          catalysts={rallyCatalysts}
          catalystsResearching={rallyCatalystsResearching}
          customCards={rallyCustomCards}
          /*
           * Keyed on WHETHER A PLEDGE EXISTS, not on how the flow was entered. Every
           * route out of a pledge entry that produced no pledge — the paused state\'s
           * own exit, a fan who left the amount step, any refusal — is the "share"
           * variant, because "You are in" over "$0 pledged" is the claim this phase
           * would otherwise ship on, saving being off.
           */
          variant={
            flowEntry.kind === "rally"
              ? "share"
              : flowEntry.kind === "pledge"
                ? pledgeCommit.pledge
                  ? "after-pledge"
                  : "share"
                : flowEntry.kind === "boost"
                ? boostCommit.boost
                  ? "after-boost"
                  : "share"
                : /*
                   * A voted entry that also pledged gets the pledge framing; one
                   * that skipped the pledge step is an ordinary post-vote share.
                   */
                  flowEntry.kind === "voted" && pledgeCommit.pledge
                  ? "after-pledge"
                  : "after-vote"
          }
          /*
           * THE VOTE WAS WRITTEN BEFORE THIS FLOW OPENED, so the pair read
           * already counts it and adding one would put a vote on the card that
           * nobody cast. The journey's own commit is the opposite case: it
           * happens after the read, which is why that entry keeps votes + 1.
           */
          countIncludesYou={flowEntry.kind === "voted"}
          /*
           * The ordinal from whichever source has one: the caller's for a rally
           * entry, the commit's for an entry that just voted. `voterCardNumber`
           * rejects anything that is not a real position, so a zero or a missing
           * read simply yields no card rather than a wrong one.
           */
          voterNumber={
            flowEntry.kind === "rally" ? flowEntry.voterNumber ?? null : committedVoterNumber
          }
          /*
           * WHICH CARD OPENS, as opposed to which cards exist.
           *
           * Only the fan who CLICKED their ordinal is taken straight to it — that
           * click is a promise about what the next screen shows. A fan who merely
           * has an ordinal (they voted a moment ago) gets the same deck in the same
           * order, opening on the canonical nomination card with theirs one step
           * away. The pledge and boost takeovers open on the card they just earned,
           * for the same reason the click does.
           */
          initialCardId={
            flowEntry.kind === "rally" && flowEntry.voterNumber != null
              ? "voter"
              : boostCommit.boost
                ? "boost"
                : pledgeCommit.pledge
                  ? "pledge"
                  : null
          }
          /*
           * The pledge fact reaches the share message only when a pledge actually
           * confirmed. A fan who reached this step through the paused state, or by
           * leaving the pledge step, shares an honest nomination message with no
           * claim about money.
           */
          pledge={
            pledgeCommit.pledge
              ? {
                  amountCents: pledgeCommit.pledge.total_amount_cents,
                  organizationName:
                    pledgeCommit.pledge.recipient_organization_name ??
                    pledgeCommit.beneficiary?.organization.name ??
                    null,
                }
              : null
          }
          /*
           * The boost fact reaches the card and the verb only from the SERVER's
           * paid row (`boostCommit.boost`), never from the amount chosen: a fan who
           * left the pay step, or whose payment failed, shares an honest message
           * with no claim about money.
           */
          boost={boostCommit.boost ? { amountCents: boostCommit.boost.amountCents } : null}
          backerName={backerCardName}
          /*
           * The fan's own reason, blended into the share message (see
           * RallyStep's `comment` prop). `comment` starts at "" and is set two
           * ways: the Comment step's onComment on a variant that visits it, or
           * `readsExistingComment`'s prefill reading whatever already sits on
           * the signature — which is what lets a standalone rally entry (no
           * Comment step ahead of it) still greet a fan who already commented
           * with their own words instead of silence.
           */
          comment={comment}
          /*
           * The caller's code for a rally entry (its vote predates this flow), the
           * commit's own for an entry that just wrote one. Null until there is a real
           * code either way: a fabricated ?ref= would attribute a share to nobody.
           */
          inviteCode={flowEntry.kind === "rally" ? flowEntry.inviteCode ?? null : committedInviteCode}
          /*
           * A8: THE RALLY STEP'S BOTTOM IS THE SAME ON EVERY VARIANT.
           *
           * Back used to vanish after a pledge or a boost, because `railLocked`
           * goes true the moment the card is saved — a guard aimed at the RAIL
           * PIPS (nothing may re-open the amount step once money has moved) that
           * also took the step's own Back with it. The step behind Rally is the
           * Comment step now, and returning to it is safe at any point, so the
           * two money variants get the same bottom block as the vote rally.
           *
           * The lock still applies where it was actually needed: a `voted` entry
           * that pledged has no Comment step after the money, so its Back would
           * reach the amount step, and that stays closed once the card is saved.
           */
          hideBack={
            flowEntry.kind === "rally" || (railLocked && !hasBackingComment)
          }
          /*
           * "View nomination" is earned by a pledge that EXISTS — it promises the fan a
           * page showing what they just did. Without one (the refusal's exit, a fan who
           * left the amount step) the honest label is the same "Done" the rally entry
           * uses, which is also what that entry must keep: collapsing the two branches
           * gave a plain rally share a pledge\'s exit label, and its own test caught it.
           */
          deferLabel={
            (flowEntry.kind === "pledge" || flowEntry.kind === "voted") && pledgeCommit.pledge
              ? PLEDGE_TAKEOVER_COPY.rallyExit
              : flowEntry.kind === "boost" && boostCommit.boost
                ? PLEDGE_TAKEOVER_COPY.rallyExit
                : flowEntry.kind === "rally" ||
                    flowEntry.kind === "pledge" ||
                    flowEntry.kind === "boost" ||
                    flowEntry.kind === "voted"
                  ? "Done"
                  : "Share later"
          }
          onContinue={() => {
            // Rally-only has nowhere further to go: Done hands back to the
            // surface that opened it (or the deck on a bare page mount). A pledge
            // entry leaves the same way — the nomination page is where the fan's
            // new pledge is now visible. A voted entry too: it opened OVER the
            // nomination page, so the honest exit is back to it.
            if (
              (flowEntry.kind === "rally" ||
                flowEntry.kind === "pledge" ||
                flowEntry.kind === "boost" ||
                flowEntry.kind === "voted") &&
              onRequestClose
            ) {
              onRequestClose();
            } else {
              go("done");
            }
          }}
          onBack={() =>
            go(
              /* The step actually behind Rally, which the backing-comment step
                 occupies for both takeovers. */
              hasBackingComment
                ? "backingComment"
                : flowEntry.kind === "pledge"
                ? "pay"
                : flowEntry.kind === "boost"
                  ? "boostPay"
                  : flowEntry.kind === "voted" && hasPledgeStep
                    ? "pledge"
                    : "comment"
            )
          }
        />
      ) : (
        <NextUpStep
          speaker={speaker}
          show={show}
          payoff={payoff}
          onRestart={reset}
          onNavigateAway={onNavigateAway}
        />
      )}

      {/*
       * Asked for only at the commit, and only when there is no identity yet.
       * Dismissing it drops the pending submit rather than leaving it armed
       * for some later, unrelated sign-in.
       */}
      <AuthenticationDialog
        open={needsAuth || voiceAuthOpen}
        /*
         * Phrased by what is actually at stake (review item 12): the fan has
         * either written something worth saving or just cast a bare vote, and
         * the dialog should say which. allowEditEmail because nothing is
         * prefilled here — a disabled empty field is a form nobody can use.
         */
        title={
          voiceAuthOpen
            ? "Sign in to add your voice"
            : pendingComment?.trim()
              ? "Sign up to save your comment"
              : "Sign up to submit your vote"
        }
        description={
          voiceAuthOpen
            ? "Your words are ready. Sign in and we'll save them with your vote."
            : "Your vote is ready. Sign in and we'll record it."
        }
        allowEditEmail
        onBeforeOAuthRedirect={() => {
          /*
           * X/Google leave the page; persist the pair + comment so the return lands
           * back here with everything intact (item 17). The record names its own
           * door, because it re-arms the VOTE commit: the journey and a card's quick
           * vote may write one, a voice entry must never (see the restore above).
           */
          if ((flowEntry.kind === "nominate" || flowEntry.kind === "quick") && speaker && show) {
            savePendingFlow(speaker, show, pendingComment ?? "", flowEntry.kind);
          }
        }}
        onOAuthRedirectFailed={() => {
          // The SAME condition that decided whether to write the record — both
          // vote-writing doors, or a card vote's failed redirect would leave the
          // record it just wrote sitting for its full 10-minute window, which is
          // the leak this callback exists to close. A provider error or a network
          // failure before the browser actually navigated away means nothing left
          // the page, so nothing here has anything to survive, and clearing now is
          // what keeps a failed attempt from later hijacking an unrelated open.
          if ((flowEntry.kind === "nominate" || flowEntry.kind === "quick") && speaker && show) {
            clearPendingFlow();
          }
        }}
        onOpenChange={(next) => {
          if (!next) {
            cancelAuth();
            voice.cancelAuth();
          }
        }}
        onComplete={() => {
          /* The replay watches for identity, not for this callback. */
        }}
      />
    </div>
  );
}
