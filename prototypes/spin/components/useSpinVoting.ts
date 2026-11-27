import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthState } from "@/hooks/useAuthState";
import { spinKeys } from "@/lib/queryKeys";
import { getUserInfo, isUserSignedIn } from "@/utils/userStorage";
import { ROOM_ROWS, roomFromSignatures, type Crowd, type SignatureRow } from "./crowd";
import { uploadVoiceRecording } from "@/prototypes/nominate/components/voiceUpload";
import { castSpinVote, clearPendingSpin, peekPendingSpin, pendingSpinKey, savePendingSpin, SPIN_SURFACE, voteTarget } from "./spinVote";
import { announceVoteCast, announceVoteUncast, voteCastOf, type NominationVoteCast } from "@/lib/nomination/voteCastEvent";
import type { SpinLanding, SpinPhase, SpinVote } from "./types";

/** Where a vote is in being saved. Shown on the summary. */
export type SaveState = "saving" | "saved" | "already" | "failed";

interface VotingArgs {
  phase: SpinPhase;
  votes: SpinVote[];
  /** A pairing by id (authored, or Uncharted between two known sides), for the resume after a redirect. */
  resolve: (id: string) => SpinLanding | null;
  /** The machine can take a pull (images in). A resume waits for it. */
  ready: boolean;
  back: () => void;
  voteFor: (landing: SpinLanding) => void;
  /** A word at the top of the screen. */
  say: (message: string) => void;
  /** Where the votes come from, on their analytics event: "spin", or a page's own Spin ("podcast_page_spin"). */
  surface?: string;
}

/** A yes the page's boards were shown that will not be written: already cast before, or its write failed. */
function retract(landing: SpinLanding): void {
  const target = voteTarget(landing);
  if (target) announceVoteUncast(voteCastOf(target));
}

/**
 * Makes a Spin yes a real vote, and owns everything that takes:
 *
 *  - Signed out, the say-why screen opens under the site's sign-in dialog.
 *    Once they are in, the dialog steps aside and they are already writing
 *    their why. Closing it without signing in takes the yes back.
 *  - X and Google leave the page: the pairing is written down first, and
 *    /spin reopens say-why for it on the way back.
 *  - Leaving say-why forward (sent, skipped, or SPIN) casts the vote, with
 *    the why in the same request. Back takes the yes back and writes nothing.
 *  - A recorded clip uploads once the vote lands, against its signature (the
 *    nominate flow's Mux path). It needs the signature, so it cannot go first,
 *    and a failed upload never takes the vote back with it.
 */
export function useSpinVoting({ phase, votes, resolve, ready, back, voteFor, say, surface = SPIN_SURFACE }: VotingArgs) {
  const pendingKey = pendingSpinKey(surface);
  const { userSignedIn, isLoaded } = useAuthState();
  const queryClient = useQueryClient();
  const [authOpen, setAuthOpen] = useState(false);
  const [saved, setSaved] = useState<Record<string, SaveState>>({});
  const votesRef = useRef(votes);
  useLayoutEffect(() => {
    votesRef.current = votes;
  });
  // Pairings whose clip has already gone up, so a retry of the vote never uploads it twice.
  const uploaded = useRef(new Set<string>());

  // Sign-in opens as say-why does (or as the identity check finishes on it), when there is no identity.
  const [authChecked, setAuthChecked] = useState<{ phase: SpinPhase; isLoaded: boolean } | null>(null);
  if (authChecked?.phase !== phase || authChecked.isLoaded !== isLoaded) {
    setAuthChecked({ phase, isLoaded });
    if (phase === "voice" && isLoaded && !isUserSignedIn()) setAuthOpen(true);
  }
  // And steps aside once they are in.
  if (authOpen && userSignedIn) setAuthOpen(false);

  const onAuthOpenChange = useCallback(
    (open: boolean) => {
      if (open) return;
      setAuthOpen(false);
      if (!isUserSignedIn()) {
        back();
        say("Sign in to count your vote");
      }
    },
    [back, say]
  );
  const onBeforeOAuthRedirect = useCallback(() => {
    const vote = votesRef.current[votesRef.current.length - 1];
    if (vote) savePendingSpin(vote.landing.id, Date.now(), pendingKey);
  }, [pendingKey]);
  const onOAuthRedirectFailed = useCallback(() => clearPendingSpin(pendingKey), [pendingKey]);

  // Back from X or Google, signed in: straight to say-why for the pairing they backed.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !ready || !isLoaded || !userSignedIn || phase !== "idle") return;
    const id = peekPendingSpin(Date.now(), pendingKey);
    if (!id) return;
    resumed.current = true;
    const landing = resolve(id);
    if (landing) voteFor(landing);
    else clearPendingSpin(pendingKey);
  }, [isLoaded, pendingKey, phase, ready, resolve, userSignedIn, voteFor]);

  const commit = useCallback(
    async (vote: SpinVote) => {
      const id = vote.landing.id;
      setSaved((m) => ({ ...m, [id]: "saving" }));
      const outcome = await castSpinVote(vote.landing, getUserInfo(), vote.comment, surface);
      if (outcome.ok) {
        // Only now: a failure keeps the record, so a retry after a redirect still knows the pairing.
        clearPendingSpin(pendingKey);
        setSaved((m) => ({ ...m, [id]: outcome.alreadySigned ? "already" : "saved" }));
        if (outcome.alreadySigned) {
          retract(vote.landing);
          say("You had already backed this one. It counts once.");
        }
        const target = voteTarget(vote.landing);
        if (target) void queryClient.invalidateQueries({ queryKey: spinKeys.room(target.podcast.id, target.speaker.slug ?? "") });
        if (vote.recording && target?.speaker.slug && !uploaded.current.has(id)) {
          if (!outcome.signatureId) {
            say("Your vote counted. The video couldn't be attached to it.");
            return;
          }
          uploaded.current.add(id);
          say("Uploading your video");
          const upload = await uploadVoiceRecording({
            podcastId: target.podcast.id,
            nominee: target.speaker.slug,
            signatureId: outcome.signatureId,
            blob: vote.recording.blob,
            mediaType: vote.recording.mediaType,
            surface,
          });
          if (upload.ok || upload.stillProcessing) {
            say(upload.ok ? "Your video is up" : "Your video is up. It shows once it finishes processing.");
            void queryClient.invalidateQueries({ queryKey: spinKeys.room(target.podcast.id, target.speaker.slug) });
          } else {
            uploaded.current.delete(id);
            say("Your vote counted. The video didn't upload.");
          }
        }
        return;
      }
      setSaved((m) => ({ ...m, [id]: "failed" }));
      retract(vote.landing);
      say(
        outcome.reason === "needs-auth"
          ? "Sign in to count your vote"
          : outcome.reason === "unresolvable"
            ? "This pairing can't take votes yet"
            : "Couldn't save your vote. Tap it on the summary to try again."
      );
    },
    [pendingKey, queryClient, say, surface]
  );

  const previous = useRef(phase);
  // The yes the page's boards were shown before it is written (hooks/useJustVoted.ts), to take back if the fan does.
  const shown = useRef<NominationVoteCast | null>(null);
  useEffect(() => {
    const was = previous.current;
    previous.current = phase;
    if (phase === "voice" && was !== "voice") {
      // A yes counts on screen at once, so the boards show it at once; the write refetches them. Signed out, it
      // waits for the sign-in and shows when it is written.
      const vote = votesRef.current[votesRef.current.length - 1];
      const target = vote && isUserSignedIn() ? voteTarget(vote.landing) : null;
      shown.current = target ? voteCastOf(target) : null;
      if (shown.current) announceVoteCast({ ...shown.current, pending: true });
      return;
    }
    if (was !== "voice" || phase === "voice") return;
    // Back from say-why lands on the card (reveal), home (idle) or, after Vote now on a suggestion, the
    // summary: the yes was taken back. Going forward from say-why never lands on any of the three.
    if (phase === "reveal" || phase === "idle" || phase === "summary") {
      if (shown.current) announceVoteUncast(shown.current);
      shown.current = null;
      return;
    }
    shown.current = null;
    const vote = votesRef.current[votesRef.current.length - 1];
    if (vote) void commit(vote);
  }, [commit, phase]);

  const retry = useCallback((vote: SpinVote) => void commit(vote), [commit]);

  return { authOpen, onAuthOpenChange, onBeforeOAuthRedirect, onOAuthRedirectFailed, saved, retry };
}

/**
 * The real room for a pairing: who has backed it, what they wrote, how many.
 * Null while it loads, and for a pairing that cannot take votes.
 */
export function useSpinRoom(landing: SpinLanding | null): Crowd | null {
  const target = landing ? voteTarget(landing) : null;
  const podcastId = target?.podcast.id ?? "";
  const nominee = target?.speaker.slug ?? "";
  const { data } = useQuery({
    queryKey: spinKeys.room(podcastId, nominee),
    enabled: Boolean(podcastId && nominee),
    staleTime: 30_000,
    queryFn: async (): Promise<Crowd> => {
      const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nominee)}/signatures?limit=${ROOM_ROWS}`);
      // A pairing nobody has backed answers 200 with no rows; a nominee the API cannot resolve reads as empty too.
      if (res.status === 404) return roomFromSignatures([], 0);
      const body = (await res.json()) as { success?: boolean; data?: { signatures?: SignatureRow[]; pagination?: { total?: number } } };
      if (!body.success || !body.data) throw new Error("room_unavailable");
      return roomFromSignatures(body.data.signatures ?? [], body.data.pagination?.total ?? 0);
    },
  });
  return data ?? null;
}
