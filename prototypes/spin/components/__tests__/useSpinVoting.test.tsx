import React from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { spinCards, spinShows, spinSpeakers } from "../data";
import { resolveLandings } from "../spinLogic";
import { castSpinVote, clearPendingSpin, peekPendingSpin, savePendingSpin } from "../spinVote";
import { useSpinVoting } from "../useSpinVoting";
import { uploadVoiceRecording } from "@/prototypes/nominate/components/voiceUpload";
import type { SpinPhase, SpinVote } from "../types";

// The real module (for the record helpers) without the real vote path, which builds a Supabase client on import.
jest.mock("@/lib/nomination/postNominationSignature", () => ({ postNominationSignature: jest.fn() }));
jest.mock("../spinVote", () => ({ ...jest.requireActual("../spinVote"), castSpinVote: jest.fn() }));
const cast = castSpinVote as jest.Mock;
jest.mock("@/prototypes/nominate/components/voiceUpload", () => ({ uploadVoiceRecording: jest.fn() }));
const upload = uploadVoiceRecording as jest.Mock;

const auth = { signedIn: true };
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userSignedIn: auth.signedIn, isLoaded: true, userInfo: null }) }));
jest.mock("@/utils/userStorage", () => ({
  isUserSignedIn: () => auth.signedIn,
  getUserInfo: () => (auth.signedIn ? { id: "u", email: "fan@example.com", first_name: "Ada", created_at: 0 } : null),
}));

const landings = resolveLandings(spinSpeakers, spinShows, spinCards);
const vote = (comment = ""): SpinVote => ({ landing: landings[0], comment, recorded: false, recording: null, pledge: null, shared: [] });

function setup(initial: { phase: SpinPhase; votes: SpinVote[]; ready?: boolean }) {
  const back = jest.fn();
  const voteFor = jest.fn();
  const say = jest.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(
    (p: { phase: SpinPhase; votes: SpinVote[]; ready?: boolean }) =>
      useSpinVoting({ phase: p.phase, votes: p.votes, resolve: (id) => landings.find((l) => l.id === id) ?? null, ready: p.ready ?? true, back, voteFor, say }),
    { initialProps: initial, wrapper }
  );
  return { ...hook, back, voteFor, say };
}

beforeEach(() => {
  cast.mockReset();
  cast.mockResolvedValue({ ok: true, alreadySigned: false, number: 7, signatureId: "sig-1" });
  upload.mockReset();
  upload.mockResolvedValue({ ok: true, playbackId: "p" });
  auth.signedIn = true;
  clearPendingSpin();
});

describe("useSpinVoting", () => {
  it("casts the vote, with the why, the moment the fan moves on from say-why", async () => {
    const { rerender, result } = setup({ phase: "voice", votes: [vote()] });
    await act(async () => rerender({ phase: "yes", votes: [vote("Ask about the book.")] }));
    expect(cast).toHaveBeenCalledTimes(1);
    // The surface is always passed now: /spin's own votes say "spin", a page's Spin says which page.
    expect(cast).toHaveBeenCalledWith(landings[0], expect.objectContaining({ email: "fan@example.com" }), "Ask about the book.", "spin");
    expect(result.current.saved[landings[0].id]).toBe("saved");
  });

  it("casts it too when they skip the why or escape with SPIN", async () => {
    for (const next of ["share", "spinning"] as SpinPhase[]) {
      cast.mockClear();
      const { rerender } = setup({ phase: "voice", votes: [vote()] });
      await act(async () => rerender({ phase: next, votes: [vote()] }));
      expect(cast).toHaveBeenCalledTimes(1);
    }
  });

  it("writes nothing when Back takes the yes back, even before the vote list catches up", async () => {
    // reveal after a spun yes, idle after VOTE NOW, summary after Vote now on a suggestion.
    for (const next of ["reveal", "idle", "summary"] as SpinPhase[]) {
      const { rerender } = setup({ phase: "voice", votes: [vote()] });
      // The vote is still in the list here on purpose: it is the phase alone that says the yes was taken back.
      await act(async () => rerender({ phase: next, votes: [vote()] }));
    }
    expect(cast).not.toHaveBeenCalled();
  });

  it("marks a failed save so the summary can offer a retry, and the retry writes again", async () => {
    cast.mockResolvedValueOnce({ ok: false, reason: "failed" });
    const { rerender, result, say } = setup({ phase: "voice", votes: [vote()] });
    await act(async () => rerender({ phase: "share", votes: [vote()] }));
    expect(result.current.saved[landings[0].id]).toBe("failed");
    expect(say).toHaveBeenCalledWith(expect.stringMatching(/Couldn't save your vote/));
    await act(async () => result.current.retry(vote()));
    expect(result.current.saved[landings[0].id]).toBe("saved");
  });

  it("uploads a recorded clip against the vote's signature once the vote lands, and never twice", async () => {
    const recording = { blob: new Blob(["v"], { type: "video/webm" }), mediaType: "video" as const };
    const withClip = { ...vote(), recorded: true, recording };
    const { rerender, result, say } = setup({ phase: "voice", votes: [vote()] });
    await act(async () => rerender({ phase: "share", votes: [withClip] }));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({ podcastId: landings[0].show.dlogosId, nominee: landings[0].speaker.dlogosSlug, signatureId: "sig-1", blob: recording.blob, mediaType: "video", surface: "spin" })
    );
    expect(say).toHaveBeenLastCalledWith("Your video is up");
    await act(async () => result.current.retry(withClip));
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("keeps the vote when the clip fails, says so, and a retry tries the clip again", async () => {
    upload.mockResolvedValueOnce({ ok: false, reason: "boom" });
    const withClip = { ...vote(), recorded: true, recording: { blob: new Blob(["v"]), mediaType: "video" as const } };
    const { rerender, result, say } = setup({ phase: "voice", votes: [vote()] });
    await act(async () => rerender({ phase: "share", votes: [withClip] }));
    expect(result.current.saved[landings[0].id]).toBe("saved");
    expect(say).toHaveBeenLastCalledWith("Your vote counted. The video didn't upload.");
    await act(async () => result.current.retry(withClip));
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("uploads nothing without a clip, or without a signature to attach it to", async () => {
    const plain = setup({ phase: "voice", votes: [vote()] });
    await act(async () => plain.rerender({ phase: "share", votes: [vote("Why not.")] }));
    expect(upload).not.toHaveBeenCalled();

    cast.mockResolvedValueOnce({ ok: true, alreadySigned: true, number: null, signatureId: null });
    const withClip = { ...vote(), recorded: true, recording: { blob: new Blob(["v"]), mediaType: "video" as const } };
    const noSig = setup({ phase: "voice", votes: [vote()] });
    await act(async () => noSig.rerender({ phase: "share", votes: [withClip] }));
    expect(upload).not.toHaveBeenCalled();
    expect(noSig.say).toHaveBeenLastCalledWith("Your vote counted. The video couldn't be attached to it.");
  });

  it("opens sign-in for a signed-out yes, and closing it without signing in takes the yes back", () => {
    auth.signedIn = false;
    const { result, back, say } = setup({ phase: "voice", votes: [vote()] });
    expect(result.current.authOpen).toBe(true);
    act(() => result.current.onAuthOpenChange(false));
    expect(result.current.authOpen).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    expect(say).toHaveBeenCalledWith("Sign in to count your vote");
  });

  it("steps sign-in aside once they are in, leaving them on say-why with the yes intact", () => {
    auth.signedIn = false;
    const { result, rerender, back } = setup({ phase: "voice", votes: [vote()] });
    expect(result.current.authOpen).toBe(true);
    auth.signedIn = true;
    rerender({ phase: "voice", votes: [vote()] });
    expect(result.current.authOpen).toBe(false);
    act(() => result.current.onAuthOpenChange(false));
    expect(back).not.toHaveBeenCalled();
  });

  it("writes the pairing down before an X or Google redirect, and resumes on it once back and signed in", () => {
    const first = setup({ phase: "voice", votes: [vote()] });
    act(() => first.result.current.onBeforeOAuthRedirect());
    expect(peekPendingSpin()).toBe(landings[0].id);

    // Back on /spin after the redirect: signed in, machine idle and ready.
    const again = setup({ phase: "idle", votes: [] });
    expect(again.voteFor).toHaveBeenCalledWith(landings[0]);
  });

  it("does not resume before the machine is ready, nor a record for a pairing that is not in the pool", () => {
    savePendingSpin(landings[0].id);
    const waiting = setup({ phase: "idle", votes: [], ready: false });
    expect(waiting.voteFor).not.toHaveBeenCalled();
    savePendingSpin("nobody--nowhere");
    const stale = setup({ phase: "idle", votes: [] });
    expect(stale.voteFor).not.toHaveBeenCalled();
    expect(peekPendingSpin()).toBeNull();
  });

  it("keeps the record through a failed save, and clears it once the vote is in", async () => {
    savePendingSpin(landings[0].id);
    cast.mockResolvedValueOnce({ ok: false, reason: "failed" });
    const { rerender, result } = setup({ phase: "voice", votes: [vote()] });
    await act(async () => rerender({ phase: "share", votes: [vote()] }));
    expect(peekPendingSpin()).toBe(landings[0].id);
    await act(async () => result.current.retry(vote()));
    expect(peekPendingSpin()).toBeNull();
  });
});
