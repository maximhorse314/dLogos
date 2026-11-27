import { useOptimistic, useRef, useState, useTransition } from "react";
import { shallowLoginEmail } from "@/utils/auth/shallowLoginEmail";
import { PLEDGE_TAKEOVER_COPY, pledgeIdentityState, type PledgeIdentityFields } from "@/lib/nominate/pledgeLogic";
import { BOOST_TAKEOVER_COPY } from "@/lib/nominate/boostLogic";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { fanAccessToken } from "@/app/_shared/lib/fanAccessToken";
import { castBackingVoteAction } from "../../_lib/actions";
import type { BackingViewer } from "../../_lib/backingViewer";
import { afterVoteInBrowser } from "../islands/voteInBrowser";
import { noteFlowWrite } from "../islands/flowExit";

export type BackingVoteStatus = "idle" | "done" | "failed";

/**
 * THE VOTE A PLEDGE OR BOOST STANDS ON (AR-1), written at the money step's press through
 * `castBackingVoteAction`. A pledge backs a nomination the fan voted for, so the vote is the
 * precondition, not a side effect: a failure stops the press with a sentence. A vote that exists
 * (the signed-in fan's, read with the step: `viewer.hasVoted`) is the answer, and nothing is
 * written. The pledge's vote is keyed to the Supabase-verified account (typed fields count only
 * once the email code checked out); the boost's mints a shallow session from the typed fields,
 * unless the email already has an account: then the server sent its code (`codeSentTo`), and the
 * press goes on once the code checks out (`verifiedIdentity`).
 * Shown at once (`useOptimistic`): the vote reads as recorded while the action runs, and rolls
 * back with its message.
 */
export function useBackingVote({
  kind,
  speaker,
  show,
  isPublic,
  viewer,
}: {
  kind: "pledge" | "boost";
  /** Null until the step's data is in (the pledge frame's first paint): nothing can be written. */
  speaker: LiveSpeaker | null;
  show: LiveShow | null;
  /** The one public-name toggle, which governs this write and the money's alike. */
  isPublic: boolean;
  /** The signed-in fan, or null: who the vote is for, and whether it exists. */
  viewer: BackingViewer | null;
}) {
  const COPY = kind === "pledge" ? PLEDGE_TAKEOVER_COPY : BOOST_TAKEOVER_COPY;
  const [status, setStatus] = useState<BackingVoteStatus>("idle");
  const [shown, showStatus] = useOptimistic<BackingVoteStatus, BackingVoteStatus>(status, (_current, next) => next);
  const [message, setMessage] = useState<string | null>(null);
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  /* "done" stands on a vote that was there before this press (nothing was written to it). */
  const [existed, setExisted] = useState(false);
  const [working, startWrite] = useTransition();
  /* Guards a double press against two writes. */
  const inFlight = useRef(false);

  const refuse = (sentence: string) => {
    setStatus("failed");
    setMessage(sentence);
    return false;
  };

  /**
   * Make sure the vote exists. Typed fields are accepted for a pledge only with `verifiedIdentity`
   * (the caller checked the email code). Resolves whether the press may go on; `false` leaves a
   * sentence in `message`, or `codeSentTo` set (the code step speaks).
   */
  const ensure = async (fields: PledgeIdentityFields | null, options: { verifiedIdentity?: boolean } = {}): Promise<boolean> => {
    if (!speaker?.slug || !show?.slug) return refuse(COPY.votingUnresolvable);
    if (status === "done") return true;
    // A vote that exists satisfies the precondition: nothing is written, and the public-name
    // choice freezes (an existing signature's listing is not this step's to change).
    if (viewer?.hasVoted) {
      setStatus("done");
      setExisted(true);
      setMessage(null);
      return true;
    }
    if (inFlight.current) return false;
    const typed = fields ? pledgeIdentityState(fields).value : null;
    if (fields && !typed) return refuse(COPY.votingFailed);
    if (kind === "pledge" && typed && !options.verifiedIdentity) return refuse(PLEDGE_TAKEOVER_COPY.identityVerificationRequired);
    if (!typed && !viewer) return refuse(COPY.votingFailed);

    inFlight.current = true;
    const podcast = show.slug;
    const guest = speaker.slug;
    return new Promise<boolean>((resolve) => {
      startWrite(async () => {
        showStatus("done");
        setMessage(null);
        try {
          // A boost's visitor with no session gets a shallow one from what they typed (no code), or,
          // for an email with an account, the code step: the press waits for the code.
          if (kind === "boost" && typed && !viewer && !options.verifiedIdentity) {
            const outcome = await shallowLoginEmail(typed);
            if (outcome.status === "code_sent") {
              setStatus("idle");
              setCodeSentTo(outcome.email);
              resolve(false);
              return;
            }
          }
          const result = await castBackingVoteAction({
            podcast,
            guest,
            kind,
            firstName: typed?.firstName ?? "",
            lastName: typed?.lastName ?? "",
            isPublic,
            accessToken: kind === "pledge" ? await fanAccessToken() : null,
          });
          if (result.success && result.data) {
            noteFlowWrite();
            afterVoteInBrowser(result.data, show);
            // The address had voted already: its signature came back as it was (`recordSignature`).
            setExisted(result.data.alreadySigned);
            setStatus("done");
            resolve(true);
            return;
          }
          const sentence =
            result.error === "nominee_unresolvable"
              ? COPY.votingUnresolvable
              : result.error === "sign_in" && kind === "pledge"
                ? PLEDGE_TAKEOVER_COPY.identityVerificationRequired
                : result.error === "vote_not_yours"
                  ? result.message ?? COPY.votingFailed
                  : COPY.votingFailed;
          resolve(refuse(sentence));
        } catch (error) {
          console.error("[useBackingVote] could not record the vote:", error);
          resolve(refuse(COPY.votingFailed));
        } finally {
          inFlight.current = false;
        }
      });
    });
  };

  return {
    /** "done" while the write runs (optimistic) and once it exists; "failed" with `message`. */
    status: shown,
    /** A sentence to render, or null. */
    message,
    /** The typed email has an account and its code was sent: show the code step for it. */
    codeSentTo,
    /** The code step closed (signed in or dismissed). */
    clearCodeSent: () => setCodeSentTo(null),
    working,
    /** Must the step ask who this is? Only for a visitor with no session at all. */
    needsIdentity: !viewer,
    /** The signed-in fan's vote on this pair exists (read with the step). */
    hasExistingVote: viewer?.hasVoted ?? false,
    /**
     * With `status` "done": the vote was already there before this press (the viewer's, or the
     * address's answered `alreadySigned`), so nothing was written to it and its listing is as it was.
     */
    voteExisted: existed,
    ensure,
  };
}
