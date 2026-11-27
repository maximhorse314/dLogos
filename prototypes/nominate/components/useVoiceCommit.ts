import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuthState } from "@/hooks/useAuthState";
import { useQuickVote } from "@/hooks/useQuickVote";
import { getFEAccessToken } from "@/utils/auth";
import { commitVote } from "./commit";
import { uploadVoiceRecording, type VoiceRecording } from "./voiceUpload";
import type { Show, Speaker } from "./data";

/**
 * The voice entry's commit: attach the fan's words (or clip) to the vote they
 * already cast, never cast another one.
 *
 * The guest page's "Add your voice" opens over an EXISTING signature, so the
 * comment write is a PUT onto that row (the same endpoint the engage modal's
 * already-voted path uses), not a signatures POST. The signature is read here
 * via useQuickVote — read-only, its sanctioned use (d12) — so the flow also
 * works from a deep link with nothing but the pair.
 *
 * IT SERVES TWO CALLERS. The voice entry is one; the other is the comment step a
 * pledge takeover offers AFTER the money lands (2026-08-19 founder round), which
 * is the same act against the same row — attach words to a signature that already
 * exists — and so runs through the same hook rather than a second write path.
 *
 * Honest edges:
 * - The read is keyed by (podcast, handle), so an X-less nominee (or a read
 *   that has not landed) falls back to the vote chokepoint, which dedupes
 *   server-side (alreadySigned) and carries the comment in the same request;
 *   if the row already existed, the PUT follows so the comment still lands —
 *   addressed by SLUG, which every nominee has (see `putComment`).
 * - An unchanged or empty comment with no recording writes nothing. "Skip" on
 *   a voice entry is a navigation, not a deletion.
 * - A recording upload failure does NOT advance the step: the words may be
 *   saved, but claiming the clip was would be a silent drop.
 */

export type VoiceCommitStatus = "idle" | "saving" | "uploading" | "processing" | "done";

export type { VoiceRecording } from "./voiceUpload";

interface UseVoiceCommitArgs {
  speaker: Speaker | null;
  show: Show | null;
  /** Only reads the signature (and accepts commits) while the entry is live. */
  enabled: boolean;
  /** Runs once everything the fan attached is genuinely saved. */
  onSaved: (comment: string) => void;
}

/**
 * `nomineeSegment` is a SLUG OR A HANDLE, and slug-first is the point.
 *
 * The route resolves its `[xHandle]` segment through `resolveNomineeIdentifier`,
 * which tries the slug lookup BEFORE the handle one — so the canonical
 * identifier works here (d10) and an X-less nominee, who has no handle at all,
 * finally has a way to attach a comment. Before this the PUT was skipped for
 * them and their words were dropped with no error.
 */
async function putComment(
  podcastId: string,
  nomineeSegment: string,
  signatureId: string,
  comment: string
): Promise<boolean> {
  const accessToken = await getFEAccessToken();
  const response = await fetch(
    `/api/v2/podcasts/${podcastId}/nominations/${nomineeSegment}/signatures/${signatureId}/comment`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ comment }),
    }
  );
  return response.ok;
}

export function useVoiceCommit({ speaker, show, enabled, onSaved }: UseVoiceCommitArgs) {
  const { userInfo } = useAuthState();
  const [status, setStatus] = useState<VoiceCommitStatus>("idle");
  const [needsAuth, setNeedsAuth] = useState(false);
  const pending = useRef<{ comment: string; recording: VoiceRecording | null } | null>(null);
  const inFlight = useRef(false);

  const handle = speaker?.handle ? speaker.handle.replace(/^@/, "").toLowerCase() : undefined;
  /*
   * WHAT THE COMMENT PUT ADDRESSES. Slug first, handle second: both resolve to
   * the same profile server-side, and only the slug exists for every nominee.
   *
   * The READ below deliberately stays handle-keyed. It is the same SWR key
   * `usePledgeVoteFirst` and `usePledgeVoteGate` build, so all three dedupe into
   * one request; re-keying it would split that for no gain, since a nominee with
   * no handle has no signature endpoint to read from either way.
   */
  const nomineeSegment = speaker?.slug ?? handle;
  const quickVote = useQuickVote({
    podcastId: show?.id ?? undefined,
    xHandle: handle,
    enabled: enabled && Boolean(show?.id && handle),
  });
  const readSignatureId = quickVote.userSignature?.id ?? null;
  const existingComment = quickVote.userSignature?.comment ?? null;

  const run = useCallback(
    async (comment: string, recording: VoiceRecording | null = null) => {
      if (!enabled || !speaker || !show || inFlight.current) return;
      if (!userInfo?.email) {
        pending.current = { comment, recording };
        setNeedsAuth(true);
        return;
      }
      const trimmed = comment.trim();
      const commentChanged = trimmed !== "" && trimmed !== (existingComment ?? "").trim();

      // Nothing new to say is not an error; the step simply moves on.
      if (!commentChanged && !recording) {
        onSaved(trimmed);
        return;
      }

      inFlight.current = true;
      setStatus("saving");
      try {
        let signatureId = readSignatureId;
        if (signatureId) {
          if (commentChanged && show.id && nomineeSegment) {
            const ok = await putComment(show.id, nomineeSegment, signatureId, trimmed);
            if (!ok) {
              setStatus("idle");
              toast.error("Couldn't save your voice", { description: "Please try again." });
              return;
            }
          }
        } else {
          const outcome = await commitVote({
            speaker,
            show,
            comment: trimmed,
            user: { ...userInfo, email: userInfo.email ?? undefined },
          });
          if (!outcome.ok) {
            setStatus("idle");
            toast.error("Couldn't save your voice", { description: "Please try again." });
            return;
          }
          signatureId = outcome.result.signature?.id ?? null;
          if (
            outcome.result.alreadySigned &&
            commentChanged &&
            signatureId &&
            show.id &&
            nomineeSegment
          ) {
            await putComment(show.id, nomineeSegment, signatureId, trimmed);
          }
        }

        if (recording) {
          if (!signatureId || !show.id || !handle) {
            setStatus("idle");
            toast.error("Couldn't upload your recording", {
              description: "Your vote is still being saved. Please try again in a moment.",
            });
            return;
          }
          const uploaded = await uploadVoiceRecording({
            podcastId: show.id,
            nominee: handle,
            signatureId,
            blob: recording.blob,
            mediaType: recording.mediaType,
            onPhase: setStatus,
          });
          if (!uploaded.ok) {
            setStatus("idle");
            if (uploaded.stillProcessing) {
              // The file is on Mux; only the confirmation timed out. Moving on
              // is honest here — the toast says what is still pending.
              toast.warning("Still processing", { description: uploaded.reason });
              onSaved(trimmed);
              return;
            }
            toast.error("Couldn't upload your recording", { description: uploaded.reason });
            return;
          }
          toast.success(
            recording.mediaType === "audio" ? "Audio uploaded" : "Video uploaded",
            { description: "It's live in Featured Videos." }
          );
        }

        setStatus("done");
        toast.success("Thanks for adding your voice.");
        onSaved(trimmed);
      } finally {
        inFlight.current = false;
      }
    },
    [enabled, speaker, show, userInfo, existingComment, readSignatureId, handle, nomineeSegment, onSaved]
  );

  /* Replay after sign-in, same shape as useVoteCommit's. */
  useEffect(() => {
    if (!userInfo?.email || pending.current === null) return;
    const { comment, recording } = pending.current;
    pending.current = null;
    setNeedsAuth(false);
    void run(comment, recording);
  }, [userInfo?.email, run]);

  const cancelAuth = useCallback(() => {
    pending.current = null;
    setNeedsAuth(false);
  }, []);

  return {
    commit: run,
    status,
    needsAuth,
    cancelAuth,
    /** For prefilling the write box with what they said before. */
    existingComment,
  };
}
