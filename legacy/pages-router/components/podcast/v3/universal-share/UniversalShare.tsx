"use client";

import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "framer-motion";
import { UniversalShareHeader } from "./UniversalShareHeader";
import StepVote from "./StepVote";
import StepVoteShare from "./StepVoteShare";
import StepShape from "./StepShape";
import StepRally from "./StepRally";
import type {
  UniversalShareProps,
  UniversalShareStep,
  VoteResult,
  ShapeResult,
  EpisodeResult,
  ContributorResult,
  HighlightResult,
  SpeakerResult,
  FanResult,
} from "./types";
import type { V3Nominee } from "../types";

interface StepInfo {
  title: string;
  subtitle: string;
  stepGroup: "vote" | "shape" | "rally";
}

function isDirectRally(
  shareNominee: VoteResult | undefined,
  shareTopic: ShapeResult | undefined,
  sharePodcast: boolean | undefined,
  shareEpisode: EpisodeResult | undefined,
  shareContributor: ContributorResult | undefined,
  shareHighlight: HighlightResult | undefined,
  shareSpeaker: SpeakerResult | undefined,
  shareFan: FanResult | undefined,
): boolean {
  return !!(shareNominee || shareTopic || sharePodcast || shareEpisode || shareContributor || shareHighlight || shareSpeaker || shareFan);
}

function deriveInitialStep(
  initialStep: "vote" | "shape" | "rally" | undefined,
  shareNominee: VoteResult | undefined,
  shareTopic: ShapeResult | undefined,
  sharePodcast: boolean | undefined,
  shareEpisode: EpisodeResult | undefined,
  shareContributor: ContributorResult | undefined,
  shareHighlight: HighlightResult | undefined,
  shareSpeaker: SpeakerResult | undefined,
  shareFan: FanResult | undefined,
  commentMode: boolean | undefined
): UniversalShareStep {
  // Comment mode reuses the vote step as a standalone "Add your voice" flow —
  // we land there directly and the stepper is hidden so the user can't
  // navigate into the regular Vote → Shape → Rally chain.
  if (commentMode) return "vote";
  if (isDirectRally(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan)) return "rally";
  // P5: always "shape". THIS was the edit that mattered, not the `:528` render guard the
  // spec cites: the guest page always asks for "shape", so on a pledge-enabled podcast this
  // line silently landed the fan on the pledge step instead -- which is how enabling pledging
  // REMOVED topics and questions from the flow.
  if (initialStep === "shape") return "shape";
  return initialStep || "vote";
}

function deriveCompletedSteps(
  shareNominee: VoteResult | undefined,
  shareTopic: ShapeResult | undefined,
  sharePodcast: boolean | undefined,
  shareEpisode: EpisodeResult | undefined,
  shareContributor: ContributorResult | undefined,
  shareHighlight: HighlightResult | undefined,
  shareSpeaker: SpeakerResult | undefined,
  shareFan: FanResult | undefined
): Set<string> {
  if (shareTopic || sharePodcast || shareEpisode || shareContributor || shareHighlight || shareSpeaker || shareFan) {
    return new Set(["vote", "shape"]);
  }
  if (shareNominee) return new Set(["vote"]);
  return new Set();
}

export function UniversalShare({
  isOpen,
  onClose,
  podcast,
  initialStep,
  initialNominee,
  initialVoteResult,
  shareNominee,
  shareTopic,
  sharePodcast,
  shareEpisode,
  shareContributor,
  shareHighlight,
  shareSpeaker,
  shareFan,
  onVoteComplete,
  onAuthRequired,
  inviteCode,
  signerStats,
  commentMode,
  commentContext,
  onCommentComplete,
  nominations,
}: UniversalShareProps & { nominations?: V3Nominee[] }) {
  const [currentStep, setCurrentStep] = useState<UniversalShareStep>(() =>
    deriveInitialStep(initialStep, shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan, commentMode)
  );
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(
    () => {
      const base = deriveCompletedSteps(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan);
      if (!isDirectRally(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan) && initialVoteResult) {
        return new Set(["vote"]);
      }
      return base;
    }
  );
  const [voteResult, setVoteResult] = useState<VoteResult | null>(
    shareNominee ?? initialVoteResult ?? null
  );
  const [shapeResult, setShapeResult] = useState<ShapeResult | null>(
    shareTopic ?? null
  );
  // Tracks the podcast when the user selects one inside the vote step (no podcast prop provided).
  const [activePodcast, setActivePodcast] = useState<typeof podcast>(podcast);
  // Back-navigation history for the mobile sheet. Forward transitions push the
  // step they're leaving; the header's Back affordance pops to it. Reset on open/close.
  const [stepHistory, setStepHistory] = useState<UniversalShareStep[]>([]);
  // Drag-to-dismiss for the mobile bottom sheet. dragListener=false on the
  // motion.div so a drag only starts when the user grabs the handle — that
  // way the scrolling content (overflow-y-auto) doesn't fight the gesture.
  const sheetDragControls = useDragControls();
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(
    null
  );

  // Set portal container on mount (client-side only)
  useEffect(() => {
    if (typeof window !== "undefined") setPortalContainer(document.body);
  }, []);

  // Sync step state whenever the modal opens or its seed data changes.
  // IMPORTANT: do NOT depend on `podcast` here — the parent often re-renders
  // with a new podcast reference (SWR revalidation etc.), and that would reset
  // step state mid-flow, bouncing the header back to its default.
  useEffect(() => {
    if (isOpen) {
      setActivePodcast(podcast); // Capture podcast at open time only
      setCurrentStep(deriveInitialStep(initialStep, shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan, commentMode));
      if (!isDirectRally(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan) && initialVoteResult) {
        setCompletedSteps(new Set(["vote"]));
        setVoteResult(initialVoteResult);
      } else {
        setCompletedSteps(deriveCompletedSteps(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan));
        setVoteResult(shareNominee ?? null);
      }
      setShapeResult(shareTopic ?? null);
      setStepHistory([]);
    } else {
      setActivePodcast(undefined);
      setCurrentStep("vote");
      setCompletedSteps(new Set());
      setVoteResult(null);
      setShapeResult(null);
      setStepHistory([]);
    }
  }, [isOpen, initialStep, initialVoteResult, shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan, commentMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stored share cards are ensured on the server (services/shareImages); this
  // parked Pages modal no longer mints them in the browser.

  // Body scroll lock
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // ESC key handler
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  // --- Step transition handlers ---

  // Advance to `next`, remembering the step we're leaving so the mobile sheet
  // can offer a Back affordance.
  const goTo = useCallback((next: UniversalShareStep) => {
    setStepHistory((h) => [...h, currentStep]);
    setCurrentStep(next);
  }, [currentStep]);

  const goBack = useCallback(() => {
    if (stepHistory.length === 0) return;
    const prev = stepHistory[stepHistory.length - 1];
    setStepHistory((h) => h.slice(0, -1));
    setCurrentStep(prev);
  }, [stepHistory]);

  const handleVote = useCallback((result: VoteResult, votedPodcast?: typeof podcast) => {
    if (votedPodcast) setActivePodcast(votedPodcast);
    setVoteResult(result);
    setCompletedSteps((prev) => new Set(prev).add("vote"));
    goTo("vote-share");

    // Notify parent so it can pin the new nomination to the top of the leaderboard
    onVoteComplete?.(result);
  }, [podcast, activePodcast, onVoteComplete, goTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleVoteShareContinue = useCallback(() => {
    goTo("shape");
  }, [goTo]);

  const handleShape = useCallback((result: ShapeResult) => {
    setShapeResult(result);
    setCompletedSteps((prev) => new Set(prev).add("shape"));
    // Skip the intermediary shape-share step — go straight to Rally.
    goTo("rally");
  }, [goTo]);

  const handleShapeSkip = useCallback(() => {
    setCompletedSteps((prev) => new Set(prev).add("shape"));
    goTo("rally");
  }, [goTo]);

  const handleDone = useCallback(() => {
    onClose();
  }, [onClose]);

  const handleStepClick = useCallback((step: "vote" | "shape" | "rally") => {
    if (completedSteps.has(step)) {
      goTo(step);
    }
  }, [completedSteps, goTo]);

  // --- Derive contextual title/subtitle per step ---

  function getStepInfo(step: UniversalShareStep): StepInfo {
    switch (step) {
      case "vote": {
        // Comment mode re-themes the vote step as "Add your voice" — same UI,
        // different framing and submission target.
        if (commentMode) {
          return {
            title: commentContext?.speakerName
              ? `Why would ${commentContext.speakerName} make a great guest?`
              : "Add your voice",
            subtitle:
              "Share your perspective — personal stories make nominations more powerful.",
            stepGroup: "vote",
          };
        }
        const speakerName = initialNominee
          ? [initialNominee.first_name, initialNominee.last_name].filter(Boolean).join(" ") || initialNominee.x_handle
          : null;
        return {
          title: speakerName ? `Vote for ${speakerName}` : "Who should come on next?",
          subtitle: speakerName
            ? "Pick a podcast to vote for them on"
            : `Nominate someone you'd love to hear on the ${(activePodcast ?? podcast)?.name ?? "podcast"}`,
          stepGroup: "vote",
        };
      }
      case "vote-share":
        return {
          title: "✅ Vote recorded",
          subtitle: "",
          stepGroup: "vote",
        };
      case "shape":
        return {
          title: "Shape the conversation",
          subtitle: "Suggest the questions and angles that should make the episode count.",
          stepGroup: "shape",
        };
      case "rally":
        if (shareEpisode) return {
          title: "Share this episode",
          subtitle: "One good episode can change everything — send it to someone who needs to hear it",
          stepGroup: "rally",
        };
        if (shareContributor) return {
          title: "Give credit where it's due",
          subtitle: "Help them earn the recognition they deserve",
          stepGroup: "rally",
        };
        if (shareHighlight) return {
          title: "Share this moment",
          subtitle: "Highlights like this are what make communities worth joining",
          stepGroup: "rally",
        };
        if (shareSpeaker) return {
          title: `Share ${shareSpeaker.name}`,
          subtitle: "Help others discover them and vote for the conversations that matter",
          stepGroup: "rally",
        };
        if (shareFan) return {
          title: `Share ${shareFan.name}'s profile`,
          subtitle: "Let your network know who's helping shape the podcasts they love",
          stepGroup: "rally",
        };
        return {
          title: sharePodcast ? `Share ${podcast?.name ?? "this podcast"}` : "Rally your friends",
          subtitle: sharePodcast
            ? "Help grow the community — every share brings in new voices"
            : "Every share gets this conversation closer to happening",
          stepGroup: "rally",
        };
    }
  }

  if (!isOpen || !portalContainer) return null;

  const stepInfo = getStepInfo(currentStep);

  const sharedContent = (
    <>
      {/* Header */}
      <UniversalShareHeader
        currentStep={stepInfo.stepGroup}
        completedSteps={completedSteps}
        title={stepInfo.title}
        subtitle={stepInfo.subtitle}
        onClose={onClose}
        onStepClick={handleStepClick}
        onBack={stepHistory.length > 0 ? goBack : undefined}
        showStepper={!commentMode && !isDirectRally(shareNominee, shareTopic, sharePodcast, shareEpisode, shareContributor, shareHighlight, shareSpeaker, shareFan)}
      />

      {/* Step content */}
      {currentStep === "vote" && (
        commentMode ? (
          // Comment mode: vote step doubles as "Add your voice". Requires a
          // pre-seeded nominee + signature — without them we render nothing
          // rather than fall back to the regular (unsafe) vote UI.
          commentContext && podcast && shareNominee?.nominee ? (
            <StepVote
              podcast={podcast}
              nominees={nominations || []}
              initialNominee={shareNominee.nominee}
              commentMode
              signatureId={commentContext.signatureId}
              initialComment={commentContext.initialComment}
              onVote={() => {}}
              onCommentComplete={(submittedComment) => {
                onCommentComplete?.(submittedComment);
                onClose();
              }}
            />
          ) : null
        ) : (
          <StepVote
            podcast={activePodcast ?? podcast}
            nominees={nominations || []}
            onVote={handleVote}
            initialNominee={initialNominee}
            onPodcastSelected={setActivePodcast}
          />
        )
      )}
      {currentStep === "vote-share" && voteResult && (activePodcast ?? podcast) && (
        <StepVoteShare
          podcast={(activePodcast ?? podcast)!}
          voteResult={voteResult}
          onContinue={handleVoteShareContinue}
          inviteCode={inviteCode}
        />
      )}
      {currentStep === "shape" && (activePodcast ?? podcast) && (
        <StepShape
          podcast={(activePodcast ?? podcast)!}
          voteResult={voteResult}
          onShape={handleShape}
          onSkip={handleShapeSkip}
          onAuthRequired={onAuthRequired}
        />
      )}
      {currentStep === "rally" && (
        <StepRally
          podcast={activePodcast ?? podcast}
          voteResult={voteResult}
          shapeResult={shapeResult}
          sharePodcast={sharePodcast}
          shareEpisode={shareEpisode}
          shareContributor={shareContributor}
          shareHighlight={shareHighlight}
          shareSpeaker={shareSpeaker}
          shareFan={shareFan}
          inviteCode={inviteCode}
          signerStats={signerStats}
          onDone={handleDone}
        />
      )}
    </>
  );

  const modalContent = (
    <div className="fixed inset-0 z-50 flex flex-col">
      {/* Backdrop — click-to-dismiss disabled; use X or ESC to close */}
      <div className="fixed inset-0 bg-black/50 dark:bg-black/60" />

      {/* Desktop Modal (sm and up) */}
      <div className="hidden sm:flex fixed inset-0 items-center justify-center p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="relative max-w-xl w-full rounded-2xl bg-white dark:bg-[#0e0b16] border border-gray-200 dark:border-dld-white/10 shadow-2xl dark:shadow-none max-h-[90vh] overflow-y-auto pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {sharedContent}
        </motion.div>
      </div>

      {/* Mobile Bottom Sheet (below sm) */}
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 300 }}
        drag="y"
        dragControls={sheetDragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.5 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 120 || info.velocity.y > 500) onClose();
        }}
        className="sm:hidden fixed inset-x-0 bottom-0 rounded-t-2xl bg-white dark:bg-[#0e0b16] border-t border-gray-200 dark:border-dld-white/10 min-h-[72vh] max-h-[90vh] overflow-y-auto pb-safe pointer-events-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle — grabs framer-motion's dragControls so swiping down
            dismisses the sheet. Pointer area expanded for a comfortable tap
            target without making the visual bar look chunkier. */}
        <div
          onPointerDown={(e) => sheetDragControls.start(e)}
          className="flex justify-center pt-3 pb-2 cursor-grab active:cursor-grabbing touch-none"
        >
          <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
        </div>
        {sharedContent}
      </motion.div>
    </div>
  );

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && modalContent}
    </AnimatePresence>,
    portalContainer
  );
}
