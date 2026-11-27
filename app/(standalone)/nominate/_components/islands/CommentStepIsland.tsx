"use client";

import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { useNextStepPrefetch } from "@/app/_shared/primitives/nextStepPrefetch";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, PenLine, Video } from "lucide-react";
import { cn } from "@/utils/utils";
import s from "../nominate.module.css";
import { useAuthState } from "@/hooks/useAuthState";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import type { VoiceRecording } from "@/lib/nominate/voiceUpload";
import {
  clearPendingFlow,
  peekPendingFlow,
  recordMatchesPair,
  savePendingFlow,
} from "@/lib/nominate/pendingFlow";
import type { OwnSignature } from "@/services/votes";
import { saveVoteCommentAction } from "../../_lib/actions";
import { castVoteAction, type VoteData } from "@/app/_shared/votes/actions";
import { flowHref, onVotedProfile, type FlowUrlState } from "../../_lib/state";
import { afterVoteInBrowser, referrerCode } from "./voteInBrowser";
import { noteFlowWrite } from "./flowExit";
import { PledgeRecap } from "../PledgeRecap";
import type { ShapeVariant } from "../ShapeCopy";
import { PENDING, pendingProps } from "../pulses";
import { useStepData } from "./StepData";
import { ShapeViewerContext, type ShapeViewerData } from "./ShapeViewer";

/*
 * Everything else loads on its own: the recorder (its first state, why a video and Start
 * recording, is in the frame, so it renders on the server; its chunk loads beside the step's),
 * the sign-in dialog, the "Vote recorded" beat and sonner on use. The writes are Server Actions
 * (`castVoteAction`, `saveVoteCommentAction`): a reference, no client code.
 */
const VoiceRecordPanel = dynamic(() => import("./VoiceRecordPanel").then((m) => m.VoiceRecordPanel), {
  // The box plus its what-to-say guide: stacked under the box until 960px, beside it from there.
  loading: () => <Bone className="h-[560px] w-full rounded-2xl md:h-[550px] min-[960px]:h-[350px]" />,
});
const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog), { ssr: false });
const VotedOverlay = dynamic(() => import("./VotedOverlay").then((m) => m.VotedOverlay), { ssr: false });

const toast = () => import("sonner").then((m) => m.toast);

/** Pairs whose "Vote recorded" beat already played this session (item 18c). */
const overlayShown = new Set<string>();

type VoiceStatus = "idle" | "saving" | "uploading" | "processing";
type Voted = { sigId: string | null; votedFor: LiveSpeaker; alreadySigned?: boolean };

/**
 * What Shape's controls need from the step's model, published once by its facts hole
 * (`shapeData`, `frames/ShapeFrame.tsx`; `useStepData`).
 */
export type ShapeData = {
  variant: ShapeVariant;
  entryKind: "nominate" | "quick" | "voice" | "voted" | "pledge" | "boost";
  speaker: LiveSpeaker;
  show: LiveShow;
  /** `?sig=`'s vote on the pair: the words attach to it, and it prefills the box. */
  existing: OwnSignature | null;
  /** A signed-in fan's own vote may exist and is the viewer part's (`ShapeViewerData`): the controls wait for it. */
  awaitsViewer: boolean;
  /** Back to the step before Shape (Pledge on a journey that offers one, else the picker); null where there is none. */
  backHref: string | null;
  rallyState: FlowUrlState;
};

/** Rally's URL after Shape: the vote's id (`?sig=`), on the profile a web pick was minted into. */
function rallyHrefOf(rallyState: FlowUrlState, sigId: string | null, votedFor?: LiveSpeaker): string {
  return flowHref({ ...onVotedProfile(rallyState, votedFor), step: "rally", door: false, sig: sigId ?? rallyState.sig });
}

/** The speaker a vote landed on: a web pick comes back as the profile it was minted into (BLD-2544). */
function votedSpeaker(speaker: LiveSpeaker, data: VoteData): LiveSpeaker {
  return { ...speaker, key: data.votedFor.slug, slug: data.votedFor.slug, handle: data.votedFor.handle, profileId: data.votedFor.profileId, web: undefined };
}

/**
 * STEP TWO, Shape: the client root of its static frame (`frames/ShapeFrame.tsx`). The frame
 * (the card, the tabs, the box, the recorder's first state, the buttons) is in the static shell;
 * `chip`, `title` and `sub` are the frame's data holes. The controls wait, pending, until the
 * step's data is published (`ShapeData`) and, where a signed-in fan's own vote may exist, until
 * the viewer part answers (`ShapeViewerData`, through the `sub` slot); the box is prefilled then.
 *
 * - `vote` (the journey, a card's quick vote): the vote is WRITTEN here, with the comment in the
 *   same write (`castVoteAction`), and shown at once (`useOptimistic`: the "Vote recorded" beat
 *   plays while the action runs; a failure rolls it back and says why). Sign-in is asked for at
 *   this commit and nowhere earlier.
 * - `voice` / `pledge` / `boost` (already voted): words attach to the EXISTING signature
 *   (`?sig=`'s or the viewer's), prefilled (`saveVoteCommentAction`).
 *
 * On success it navigates to Rally, carrying the signature id (`?sig=`) so the server can render
 * the fan's own ?ref= link and Voter #N card.
 */
export function CommentStepIsland({
  step,
  chip,
  title,
  sub,
}: {
  step: "comment" | "backingComment";
  chip: ReactNode;
  title: ReactNode;
  /** The line under the title; on a step with a viewer part, its `ViewerSwap` (which publishes `ShapeViewerData`). */
  sub: ReactNode;
}) {
  const data = useStepData<ShapeData>();
  const { status: viewerStatus } = useViewer();
  const [viewer, setViewer] = useState<ShapeViewerData | null>(null);
  const router = useRouter();
  const { userInfo } = useAuthState();
  const pairKey = data ? `${data.speaker.key}:${data.show.slug}` : "";

  /** The vote the words attach to: `?sig=`'s, else the signed-in fan's. */
  const existing = data?.existing ?? viewer?.existing ?? null;
  // A signed-out fan's controls go at once; a signed-in fan's wait for their own vote.
  const ready = data !== null && (!data.awaitsViewer || viewerStatus === "out" || viewer !== null);

  // Video first (C2, 2026-10-07): every entry opens on the recorder (no URL asks for the box).
  const [mode, setMode] = useState<"write" | "record">("record");
  const [comment, setComment] = useState("");
  /** The vote the box was prefilled from: once per vote, when it is known. */
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null);
  if (ready && existing && prefilledFrom !== existing.id) {
    setPrefilledFrom(existing.id);
    if (existing.comment && comment.trim() === "") setComment(existing.comment);
  }
  const [recording, setRecording] = useState<VoiceRecording | null>(null);
  const [status, setStatus] = useState<VoiceStatus | "committing" | "idle">("idle");
  const [needsAuth, setNeedsAuth] = useState(false);
  /** The interrupted submit had words in it: the sign-in sheet offers to save the comment. */
  const [authHasWords, setAuthHasWords] = useState(false);
  const [voted, setVoted] = useState<Voted | null>(null);
  const [optimisticVoted, showVoted] = useOptimistic<Voted | null, Voted>(voted, (_, next) => next);
  const [, startVote] = useTransition();
  const pending = useRef<string | null>(null);
  /** The recording a sign-in interrupted, replayed with `pending`. Null when the fan chose Skip. */
  const pendingRecording = useRef<VoiceRecording | null>(null);
  /** The vote this step already wrote, so a retry after a failed upload never votes twice. */
  const castVote = useRef<Voted | null>(null);
  /** "Continue to share" pressed before the vote's answer came back. */
  const continueOnCast = useRef(false);
  const restoredRef = useRef(false);
  const restoreChecked = useRef(false);
  const inFlight = useRef(false);

  // Shape always hands over to Rally (C1: a journey's Pledge comes before it). `votedFor` is the
  // profile a vote just landed on: a web pick's minted row (BLD-2544).
  const toRally = useCallback(
    (sigId: string | null, votedFor?: LiveSpeaker) => {
      if (!data) return;
      router.push(rallyHrefOf(data.rallyState, sigId, votedFor), { scroll: false });
    },
    [router, data],
  );

  const askToSignIn = (text: string, take: VoiceRecording | null) => {
    pending.current = text;
    pendingRecording.current = take;
    setAuthHasWords(Boolean(text.trim()));
    setNeedsAuth(true);
  };

  /** The vote, through the Server Action. Null when it did not land (the fan was told why). */
  const writeVote = async ({ speaker, show, rallyState }: ShapeData, text: string, take: VoiceRecording | null): Promise<Voted | null> => {
    const result = await castVoteAction({
      podcast: show.slug,
      guest: speaker.web ? null : speaker.slug,
      web: speaker.web ? { searchId: speaker.web.searchId, personKey: speaker.web.personKey } : null,
      comment: text,
      firstName: userInfo?.first_name ?? "",
      lastName: userInfo?.last_name ?? "",
      username: userInfo?.username ?? null,
      referrerCode: referrerCode(),
    }).catch(() => null);
    if (result?.success && result.data) {
      noteFlowWrite();
      afterVoteInBrowser(result.data, show);
      if (result.data.alreadySigned) {
        (await toast()).success("You have already voted for this pairing", { description: "Your comment and share still count." });
      }
      return { sigId: result.data.signatureId, votedFor: votedSpeaker(speaker, result.data), alreadySigned: result.data.alreadySigned };
    }
    if (result?.error === "sign_in") {
      askToSignIn(text, take);
      return null;
    }
    if (result?.error === "needs_review" && result.data && "existing" in result.data) {
      // The web pick matched a PROFILE already on dLogos by name (not a nomination): nothing was
      // created and no vote was cast. One match: offer to vote on that profile. Several: which one
      // it is is the fan's call, so none is offered.
      const [only, ...more] = result.data.existing;
      const single = only && more.length === 0 ? only : null;
      (await toast()).error(`${speaker.name} already has a dLogos profile`, {
        description: single
          ? "Vote on their profile instead, so your vote counts for them."
          : "Search their name and pick their profile, so your vote counts for them.",
        ...(single
          ? {
              action: {
                label: "Use their profile",
                onClick: () => router.push(flowHref({ ...rallyState, web: null, guest: single.slug, step: "comment" }), { scroll: false }),
              },
            }
          : {}),
      });
      return null;
    }
    (await toast()).error(result?.message ?? "Could not record your vote. Please try again.");
    return null;
  };

  /** A recording uploads against the vote just written (Mux). Null when it did not; the fan keeps the clip. */
  const upload = async ({ speaker, show }: ShapeData, sigId: string | null, take: VoiceRecording): Promise<"ok" | "processing" | null> => {
    const t = await toast();
    /** The nominee as the recording's upload names them: their profile slug. */
    const nomineeSegment = speaker.slug ?? undefined;
    const uploaded =
      sigId && show.id && nomineeSegment
        ? await (await import("@/lib/nominate/voiceUpload")).uploadVoiceRecording({
            podcastId: show.id,
            nominee: nomineeSegment,
            signatureId: sigId,
            blob: take.blob,
            mediaType: take.mediaType,
            onPhase: setStatus,
          })
        : { ok: false as const, reason: "We could not find your vote to attach it to." };
    if (uploaded.ok) {
      // Stays until the fan closes it: it is the only word that the recording landed, and it rides to Rally.
      t.success(take.mediaType === "audio" ? "Audio uploaded" : "Video uploaded", {
        description: "It's live in Featured Videos.",
        duration: Infinity,
      });
      return "ok";
    }
    if ("stillProcessing" in uploaded && uploaded.stillProcessing) {
      t.warning("Still processing", { description: uploaded.reason });
      return "processing";
    }
    t.error("Your vote is in, but your recording did not upload", {
      description: `${uploaded.reason} Press Add your voice to try again, or Skip for now.`,
    });
    return null;
  };

  /* ── the vote write ─────────────────────────────────────────────── */
  const runVote = (d: ShapeData, text: string, take: VoiceRecording | null) => {
    if (inFlight.current) return;
    if (!userInfo?.email) return askToSignIn(text, take);
    inFlight.current = true;
    // With nothing to upload the vote shows at once: the beat plays while the action runs.
    const optimistic = !take && !castVote.current && !overlayShown.has(pairKey);
    startVote(async () => {
      try {
        if (optimistic) showVoted({ sigId: null, votedFor: d.speaker });
        if (!castVote.current) {
          setStatus("committing");
          const cast = await writeVote(d, text, take);
          if (!cast) {
            setStatus("idle");
            return;
          }
          if (restoredRef.current) clearPendingFlow();
          // Catalyst research starts at the vote, so pills can be ready by the share step.
          void import("@/app/_shared/share/useCatalystResearch").then((m) => {
            const pair = m.pairCatalystRef(cast.votedFor, d.show);
            if (pair) void m.requestCatalystResearch(pair);
          });
          castVote.current = cast;
        }
        const { sigId, votedFor } = castVote.current;
        if (take && (await upload(d, sigId, take)) === null) {
          setStatus("idle");
          return;
        }
        if (continueOnCast.current || overlayShown.has(pairKey)) toRally(sigId, votedFor);
        else setVoted({ sigId, votedFor });
      } finally {
        inFlight.current = false;
      }
    });
  };

  /* ── words on the existing signature ───────────────────────────── */
  const runVoice = async (d: ShapeData, text: string, take: VoiceRecording | null) => {
    if (inFlight.current) return;
    if (!userInfo?.email) return askToSignIn(text, take);
    const trimmed = text.trim();
    const changed = trimmed !== "" && trimmed !== (existing?.comment ?? "").trim();
    // Nothing new to say is a navigation, but only with a signature in hand.
    if (!changed && !take && existing) {
      toRally(existing.id);
      return;
    }
    inFlight.current = true;
    setStatus("saving");
    const t = await toast();
    try {
      const saveWords = async (signatureId: string) => {
        const result = await saveVoteCommentAction({
          podcast: d.show.slug,
          guest: d.speaker.slug ?? "",
          signatureId,
          comment: trimmed,
          variant: d.variant === "vote" ? "voice" : d.variant,
        }).catch(() => null);
        if (result?.error === "sign_in") askToSignIn(text, take);
        else if (!result?.success) t.error(result?.message ?? "Couldn't save your voice. Please try again.");
        else noteFlowWrite();
        return Boolean(result?.success);
      };
      let signatureId = existing?.id ?? null;
      if (signatureId) {
        if (changed && !(await saveWords(signatureId))) return setStatus("idle");
      } else {
        // No vote in hand (no ?sig=, a fan the viewer read could not place): write it, with the words.
        const cast = await writeVote(d, trimmed, take);
        if (!cast) return setStatus("idle");
        signatureId = cast.sigId;
        // An address that had already voted keeps its old words unless these are saved too.
        if (cast.alreadySigned && signatureId && changed) await saveWords(signatureId);
      }
      if (take) {
        const uploaded = await upload(d, signatureId, take);
        if (uploaded === null) return setStatus("idle");
        // The upload already said so (or that it is still processing): one message, not two.
        return toRally(signatureId);
      }
      if (changed) t.success("Thanks for adding your voice.");
      toRally(signatureId);
    } finally {
      inFlight.current = false;
    }
  };

  /** "Skip for now" never sends the recording: a clip the fan walked away from is not posted. */
  const submit = (withRecording: boolean) => {
    if (!data || !ready) return;
    const take = withRecording ? recording : null;
    if (data.variant === "vote") runVote(data, comment, take);
    else void runVoice(data, comment, take);
  };
  const attaches = data?.variant !== "vote";

  // Rally, prefetched whole once its URL is known (page.md §11): with the vote the words attach to,
  // or, on a new vote, with the vote just written while its beat plays.
  useNextStepPrefetch(
    !data || !ready ? null : voted ? rallyHrefOf(data.rallyState, voted.sigId, voted.votedFor) : attaches && existing ? rallyHrefOf(data.rallyState, existing.id) : null,
  );

  /*
   * The OAuth round trip's other half, vote-writing entries only, once the step's data is here.
   * An effect on purpose: the frame renders the comment box, so a lazy initializer would mismatch
   * on hydration; peekPendingFlow is not a snapshot (it drops expired records against the clock);
   * and the record is cleared once the vote commits, so text derived from it would revert. The
   * same run arms `pending` for the replay effect below, in the same commit.
   */
  useEffect(() => {
    if (!data || restoreChecked.current) return;
    restoreChecked.current = true;
    if (data.variant !== "vote" || (data.entryKind !== "nominate" && data.entryKind !== "quick")) return;
    const record = peekPendingFlow();
    if (!record || record.entry !== data.entryKind || record.path !== window.location.pathname) return;
    if (!recordMatchesPair(record, data.speaker, data.show)) return;
    restoredRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot restore of a device-stored draft after a redirect (see above)
    setComment(record.comment);
    pending.current = record.comment;
  }, [data]);

  /* The replay: watches for identity appearing, not for the dialog's callback. */
  useEffect(() => {
    if (!data || !userInfo?.email || pending.current === null) return;
    const text = pending.current;
    const take = pendingRecording.current;
    pending.current = null;
    pendingRecording.current = null;
    setNeedsAuth(false);
    if (data.variant === "vote") runVote(data, text, take);
    else void runVoice(data, text, take);
  }, [userInfo?.email, data]);

  const onOverlayDone = useCallback(() => {
    overlayShown.add(pairKey);
    const cast = castVote.current;
    // Pressed while the vote is still on its way: go as soon as it lands.
    if (!cast) {
      continueOnCast.current = true;
      return;
    }
    toRally(cast.sigId, cast.votedFor);
  }, [pairKey, toRally]);

  const committing = status !== "idle";
  const hasSomething = comment.trim() !== "" || recording !== null;
  const busyLabel =
    status === "uploading"
      ? "Uploading your recording"
      : status === "processing"
        ? "Processing your recording"
        : data?.variant === "vote"
          ? "Recording your vote"
          : "Saving your voice";
  const backing = step === "backingComment";
  const primary = pendingProps(ready, cn(s.btnPrimary, !hasSomething && s.btnPrimaryWaiting, committing && s.btnBusy));

  return (
    <ShapeViewerContext.Provider value={setViewer}>
      {optimisticVoted && data ? <VotedOverlay speaker={data.speaker} show={data.show} onDone={onOverlayDone} /> : null}
      {/* Hidden, not unmounted, behind the beat: a rolled-back vote shows the step as it was. */}
      <div
        className={s.stepWrap}
        style={optimisticVoted ? { display: "none" } : undefined}
        {...skeletonId("nominate-step")}
        {...skeletonTarget("nominate-step")}
      >
        {chip}
        {/* Shape after money keeps the recap row under the chip, filled only for the fan's own confirmed pledge. */}
        {backing ? <PledgeRecap fact={data?.variant === "pledge" ? (viewer?.pledgeRecap ?? null) : null} /> : null}
        <div className={mode === "record" ? `${s.stepCard} ${s.stepCardVideo}` : s.stepCard}>
          {title}
          {sub}

          <div className={s.modeRow} role="tablist" aria-label="How to comment">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "write"}
              className={mode === "write" ? `${s.modeBtn} ${s.modeBtnOn}` : s.modeBtn}
              onClick={() => setMode("write")}
            >
              <PenLine size={15} aria-hidden="true" />
              Write a comment
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "record"}
              className={mode === "record" ? `${s.modeBtn} ${s.modeBtnOn}` : s.modeBtn}
              onClick={() => setMode("record")}
            >
              <Video size={15} aria-hidden="true" />
              Record a video
            </button>
          </div>

          {mode === "write" ? (
            <>
              {/* Pending until the vote it may be prefilled from is known. */}
              <textarea
                {...pendingProps(ready, s.textarea)}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={data ? `Why ${data.speaker.shortName} on ${data.show.name}?` : undefined}
                aria-label={data ? `Why ${data.speaker.name} on ${data.show.name}?` : "Your comment"}
              />
              <p className={s.textareaNote}>It could also be featured throughout the dLogos ecosystem.</p>
            </>
          ) : (
            <VoiceRecordPanel
              busy={status === "uploading" || status === "processing" ? status : null}
              guestName={data?.speaker.shortName}
              showName={data?.show.name}
              namesPending={data === null}
              recording={recording}
              onRecordingChange={setRecording}
              onTranscript={(transcript) => setComment((current) => (current.trim() === "" ? transcript : current))}
            />
          )}

          <div className={s.stepActions}>
            {backing ? (
              <span aria-hidden="true" />
            ) : !data ? (
              <span className={cn(s.btnGhost, PENDING)} aria-disabled="true">
                Back
              </span>
            ) : data.backHref ? (
              <SiteLink href={data.backHref} scroll={false} className={s.btnGhost}>
                Back
              </SiteLink>
            ) : (
              <span aria-hidden="true" />
            )}
            <div className={s.stepActionsEnd}>
              <button type="button" {...pendingProps(ready, s.btnQuiet)} onClick={() => submit(false)} disabled={!ready || committing}>
                Skip for now
              </button>
              <button type="button" {...primary} onClick={() => submit(true)} disabled={!ready || committing}>
                {committing ? <Loader2 size={16} className={s.busySpin} aria-hidden="true" data-testid="voice-busy-spinner" /> : null}
                {committing ? busyLabel : "Add your voice"}
                {committing ? null : <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        {needsAuth && data ? (
          <SignInDialog
            title={attaches ? "Sign in to add your voice" : authHasWords ? "Sign up to save your comment" : "Sign up to submit your vote"}
            description={attaches ? "Your words are ready. Sign in and we'll save them with your vote." : "Your vote is ready. Sign in and we'll record it."}
            onBeforeOAuthRedirect={() => {
              if (data.variant === "vote" && (data.entryKind === "nominate" || data.entryKind === "quick")) {
                savePendingFlow(data.speaker, data.show, pending.current ?? "", data.entryKind);
              }
            }}
            onOAuthRedirectFailed={() => {
              if (data.variant === "vote" && (data.entryKind === "nominate" || data.entryKind === "quick")) clearPendingFlow();
            }}
            onClose={() => {
              pending.current = null;
              setNeedsAuth(false);
            }}
            // Only closes the sheet: the replay watches for identity, and runs the pending write. The
            // sign-in itself is a write for the exits (the caller's page shows the fan signed out).
            onSignedIn={() => {
              noteFlowWrite();
              setNeedsAuth(false);
            }}
          />
        ) : null}
      </div>
    </ShapeViewerContext.Provider>
  );
}
