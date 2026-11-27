import React, { useCallback, useMemo, useState } from "react";
import { NominateModal } from "@/components/nominate/NominateModalLazy";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import type { FlowEntry } from "@/prototypes/nominate/components/logic";
import {
  speakerIdentifier,
  type SignaturePostData,
  type SignatureTarget,
} from "@/lib/nomination/postNominationSignature";

type QuickVoteTarget = SignatureTarget;

interface UseEngageQuickVoteOptions {
  /** Called with the vote target after a successful signature POST. The
   *  optional second arg carries the server's signature record so the
   *  caller can set local hasSigned state immediately (without waiting on
   *  SWR revalidation + signer_id match). */
  onVoteSuccess?: (target: QuickVoteTarget, signature?: SignaturePostData) => void;
  /** Called after the user successfully saves a comment in the comment step.
   *  Use this to revalidate page-level SWR keys so the new comment text
   *  appears in supporters / votes lists without a manual refresh. */
  onCommentSaved?: () => void;
}

interface UseEngageQuickVoteResult {
  // Wire this to the caller's Vote button onClick.
  trigger: (target: QuickVoteTarget) => void;
  // Like trigger but for a vote that's ALREADY been posted (e.g.
  // NominationSignForm.handleSubmit already POSTed signature + comment
  // together) — opens the modal in the already-voted state instead of
  // deferring another commit.
  openModal: (target: QuickVoteTarget) => void;
  // Render this once at the call site (it's a portal under the hood).
  modal: React.ReactElement | null;
  // Always false — no request is in flight at trigger time anymore (see
  // module docstring). Kept for callers that disable/spin a button on it.
  isVoting: boolean;
}

/**
 * Quick-vote-and-engage helper: what a nomination card's Vote button opens.
 *
 * Attach `trigger` to that button and render `modal` once anywhere in the
 * caller's tree (a button row, a card grid). One open modal at a time, switched
 * as the fan clicks different rows.
 *
 * Every card vote in the app comes through here. The pair arrives LOCKED
 * (the fan chose it by pressing that card) and the fan lands on Comment.
 * Sign-in is asked for at the commit and nowhere earlier: sign up after "Add
 * your voice", not before it.
 *
 * Mounts its own `NominateModal` instance locally rather than going through
 * any shared context — the legacy engage flow (EngageProvider/EngageModal
 * and its localStorage persistence) has been removed from the app entirely.
 *
 * WHAT IS UNCHANGED EITHER WAY, and it is the property that matters: NOTHING IS
 * POSTED WHEN THE MODAL OPENS. No signature exists until the fan taps Skip or
 * Add your voice on the comment step; THAT single request creates the signature
 * with whatever comment was typed, so the Slack "podcast votes" notifier (which
 * fires on INSERT) sees the comment instead of a later PUT it never saw.
 *
 * `openModal` is the other door: a vote this caller ALREADY posted (the
 * nomination page's inline form). It opens the already-voted entry, which
 * attaches words to that signature and never casts a second vote.
 */
export function useEngageQuickVote(options?: UseEngageQuickVoteOptions): UseEngageQuickVoteResult {
  const [target, setTarget] = useState<QuickVoteTarget | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  // True only for the `openModal` (already-posted-elsewhere) path.
  const [alreadyVoted, setAlreadyVoted] = useState(false);
  const onVoteSuccessRef = React.useRef(options?.onVoteSuccess);
  React.useEffect(() => { onVoteSuccessRef.current = options?.onVoteSuccess; }, [options?.onVoteSuccess]);
  const onCommentSavedRef = React.useRef(options?.onCommentSaved);
  React.useEffect(() => { onCommentSavedRef.current = options?.onCommentSaved; }, [options?.onCommentSaved]);
  const targetRef = React.useRef(target);
  React.useEffect(() => { targetRef.current = target; }, [target]);

  const trigger = useCallback((next: QuickVoteTarget) => {
    setTarget(next);
    setAlreadyVoted(false);
    setIsOpen(true);
  }, []);

  // Open the modal for a vote that's already been posted elsewhere. Used by
  // callers that already cast the vote themselves (e.g. inline form submit)
  // and just need the post-vote engage flow, not another commit.
  const openModal = useCallback((next: QuickVoteTarget) => {
    setTarget(next);
    setAlreadyVoted(true);
    setIsOpen(true);
  }, []);

  /*
   * The engage config the flow is opened with. Only the pair and the intent: the
   * flow owns its own step machine, so there are no stepIds, stepProps or labels
   * to translate — which is also why this shape is one the cutover seam accepts
   * (`lib/nominate/canHandleEngageConfig`) rather than one it would refuse.
   *
   * `context` is filled even though nothing here calls `buildEngageKey`, because
   * QUICK_VOTE is a SCOPED intent and that helper throws for a scoped config with
   * none. A config that would crash the provider if it ever reached it is not a
   * config to hand around.
   */
  const flowConfig = useMemo<EngageOpenConfig | null>(() => {
    if (!target) return null;
    const identifier = speakerIdentifier(target.speaker);
    return {
      intent: ENGAGE_INTENTS.QUICK_VOTE,
      context: identifier ? `${target.podcast.id}:${identifier}` : undefined,
      initialSpeaker: target.speaker,
      initialPodcast: target.podcast,
    };
  }, [target]);

  /*
   * Which door the flow opens on.
   *
   * `trigger` is a vote that has not happened yet, so the quick entry writes it at
   * the comment commit. `openModal` is a vote the caller already posted, so the
   * voted entry attaches words to that signature and casts nothing — the same
   * distinction `alreadyVoted` draws for the old modal below, stated as an entry
   * instead of as a step prop.
   */
  const flowEntry = useMemo<FlowEntry>(
    () => (alreadyVoted ? { kind: "voted" } : { kind: "quick" }),
    [alreadyVoted]
  );

  /*
   * The flow's committed vote, reported to the caller in the shape every caller
   * already expects. The pair is not re-read off the flow: a quick entry's pair is
   * LOCKED, so the target it opened with is the pair it committed for, and handing
   * back the caller's own object is what keeps `votedKey(target)` and the local
   * hasSigned latches working unchanged.
   */
  const handleFlowVoteCommitted = useCallback(
    (_speaker: unknown, _show: unknown, signature?: SignaturePostData) => {
      if (targetRef.current) onVoteSuccessRef.current?.(targetRef.current, signature);
    },
    []
  );

  const modal = !target ? null : (
    <NominateModal
      open={isOpen}
      onClose={() => setIsOpen(false)}
      config={flowConfig}
      entry={flowEntry}
      onVoteCommitted={handleFlowVoteCommitted}
      /*
       * A voted entry saves its words with a PUT onto the existing signature, which
       * is a comment and not a vote — so it lands on the comment hook, never on the
       * vote one. Callers use it to revalidate the lists the new words appear in.
       */
      onVoiceSaved={() => onCommentSavedRef.current?.()}
    />
  );

  return { trigger, openModal, modal, isVoting: false };
}

