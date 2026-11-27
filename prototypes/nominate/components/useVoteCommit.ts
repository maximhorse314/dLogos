import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuthState } from "@/hooks/useAuthState";
import { commitVote } from "./commit";
import type { SignaturePostResult } from "@/lib/nomination/postNominationSignature";
import type { Show, Speaker } from "./data";

/**
 * Casting the vote, including the sign-in that may be needed to do it.
 *
 * WHY AUTH IS ASKED FOR LAST. A fan who has picked a pairing and written why
 * has already done the work; putting a sign-in wall before that throws it
 * away. So the flow runs signed-out all the way to the commit, and only then
 * asks — with the comment held in a ref so it survives the round trip and is
 * replayed the moment identity appears.
 *
 * The ref is cleared when the fan dismisses the dialog. Without that, a
 * later unrelated sign-in (from the navbar, minutes afterwards) would find a
 * pending submit and post a vote nobody asked for. Production's comment step
 * carries the same guard for the same reason.
 */

export type CommitStatus = "idle" | "committing" | "done";

interface UseVoteCommitArgs {
  speaker: Speaker | null;
  show: Show | null;
  /**
   * Runs once the vote is genuinely recorded, never optimistically.
   *
   * It is handed the server's own result, because the row it describes is the
   * only place two facts exist: the signature id and the invite code. Callers
   * outside the flow (a card wanting local hasSigned state, a rally link wanting
   * ?ref= attribution) had no way to reach either while this callback took
   * nothing, so they were re-deriving or dropping them.
   */
  onCommitted: (result: SignaturePostResult) => void;
}

export function useVoteCommit({ speaker, show, onCommitted }: UseVoteCommitArgs) {
  const { userInfo } = useAuthState();
  const [status, setStatus] = useState<CommitStatus>("idle");
  const [needsAuth, setNeedsAuth] = useState(false);
  /**
   * The comment waiting on a sign-in, mirrored into state so the auth dialog
   * can phrase itself ("save your comment" vs "submit your vote") and so a
   * caller persisting the flow across an OAuth redirect can read it.
   */
  const pending = useRef<string | null>(null);
  const [pendingComment, setPendingComment] = useState<string | null>(null);
  /** Guards against a double commit if the fan hits the button twice. */
  const inFlight = useRef(false);

  const run = useCallback(
    async (comment: string) => {
      if (!speaker || !show || inFlight.current) return;
      inFlight.current = true;
      setStatus("committing");

      const outcome = await commitVote({
        speaker,
        show,
        comment,
        user: userInfo ? { ...userInfo, email: userInfo.email ?? undefined } : null,
      });

      inFlight.current = false;

      if (outcome.ok) {
        setStatus("done");
        // An existing signature is a success from the fan's point of view:
        // what they asked for is true. It just is not new.
        if (outcome.result.alreadySigned) {
          toast.success("You have already voted for this pairing", {
            description: "Your comment and share still count.",
          });
        }
        onCommitted(outcome.result);
        return;
      }

      setStatus("idle");
      if (outcome.reason === "needs-auth") {
        pending.current = comment;
        setPendingComment(comment);
        setNeedsAuth(true);
        return;
      }
      if (outcome.reason === "unresolvable") {
        toast.error("This pairing cannot be voted for yet", {
          description: "We could not resolve the show or the speaker.",
        });
        return;
      }
      /*
       * The server found profiles that may already be this person. That is not
       * a failure and not something to resolve by guessing: attributing a vote
       * to the wrong person is worse than asking the fan to pick.
       */
      if (outcome.reason === "needs-review") {
        toast.error("We may already have them", {
          description: "Search for them by name and pick the right profile.",
        });
        return;
      }
      toast.error("Could not record your vote", { description: "Please try again." });
    },
    [speaker, show, userInfo, onCommitted],
  );

  /*
   * The replay. It watches for identity appearing rather than firing from the
   * dialog's own callback, because useAuthState surfaces the new user on a
   * later render than the one the dialog closes on.
   */
  useEffect(() => {
    if (!userInfo?.email || pending.current === null) return;
    const comment = pending.current;
    pending.current = null;
    setPendingComment(null);
    setNeedsAuth(false);
    void run(comment);
  }, [userInfo?.email, run]);

  const cancelAuth = useCallback(() => {
    pending.current = null;
    setPendingComment(null);
    setNeedsAuth(false);
  }, []);

  /*
   * resume: hand the hook a comment to replay as if it had been pending all
   * along. Used after an OAuth round trip, where the page reloaded and the
   * in-memory pending ref died with it — the persisted record re-arms it and
   * the identity-watch effect above does the rest.
   */
  const resume = useCallback((comment: string) => {
    pending.current = comment;
    setPendingComment(comment);
  }, []);

  return { commit: run, status, needsAuth, cancelAuth, pendingComment, resume };
}
