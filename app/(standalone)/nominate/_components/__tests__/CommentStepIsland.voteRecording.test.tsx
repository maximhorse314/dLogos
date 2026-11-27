import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { flowHref, parseFlowUrl } from "../../_lib/state";

/**
 * A video recorded on a FRESH vote ("Tell us why you are voting!") used to be thrown away.
 * That step mounted a local-only recorder that said "uploading arrives with the next wiring
 * pass", and the vote was written with the text alone. The voice, pledge and boost steps
 * already uploaded through Mux; the fresh vote now records and uploads the same way, against
 * the signature the vote just created.
 */

const push = jest.fn();
const prefetch = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch }) }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { id: "fan-1", email: "fan@example.com" } }),
}));
jest.mock("@/app/_shared/share/useCatalystResearch", () => ({
  pairCatalystRef: () => null,
  requestCatalystResearch: jest.fn(),
}));
jest.mock("../islands/VotedOverlay", () => ({
  VotedOverlay: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      overlay done
    </button>
  ),
}));

const toastError = jest.fn();
jest.mock("sonner", () => ({
  toast: { error: (...a: unknown[]) => toastError(...a), success: jest.fn(), warning: jest.fn() },
}));

// The real panel drives the camera; here it hands up a finished recording on a click.
jest.mock("../islands/VoiceRecordPanel", () => ({
  VoiceRecordPanel: ({ onRecordingChange }: { onRecordingChange: (r: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onRecordingChange({ blob: new Blob(["clip"], { type: "video/webm" }), mediaType: "video" })}
    >
      finish recording
    </button>
  ),
}));

const castVoteAction = jest.fn();
const saveVoteCommentAction = jest.fn();
jest.mock("../../_lib/actions", () => ({
  saveVoteCommentAction: (...args: unknown[]) => saveVoteCommentAction(...args),
}));
jest.mock("@/app/_shared/votes/actions", () => ({
  castVoteAction: (...args: unknown[]) => castVoteAction(...args),
}));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn(), referrerCode: () => null }));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

/* The sign-in sheet's stand-in: its two ways out. */
jest.mock("@/app/_shared/auth/SignInDialog", () => ({
  SignInDialog: ({ onSignedIn, onClose }: { onSignedIn?: () => void; onClose: () => void }) => (
    <div data-testid="sign-in-dialog">
      <button type="button" onClick={() => onSignedIn?.()}>
        signed in
      </button>
      <button type="button" onClick={onClose}>
        close sign-in
      </button>
    </div>
  ),
}));
/** The action's answer for a vote that landed on `who`. */
const voted = (who: { slug: string | null; profileId?: string | null }, alreadySigned = false) => ({
  success: true,
  data: { signatureId: SIG_ID, inviteCode: null, signatureNumber: 1, alreadySigned, votedFor: { slug: who.slug, handle: null, profileId: who.profileId }, shareAlias: null },
});

const uploadVoiceRecording = jest.fn();
jest.mock("@/lib/nominate/voiceUpload", () => ({
  uploadVoiceRecording: (...args: unknown[]) => uploadVoiceRecording(...args),
}));

// A signed-out visitor (the hint said so): the controls go once the step's data is published.
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: "out", viewer: null }) }));

import { renderShape } from "./shapeHarness";

const show = {
  key: "the-peel-with-turner-novak",
  slug: "the-peel-with-turner-novak",
  id: "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  name: "The Peel with Turner Novak",
  imageUrl: "",
  totals: null,
  domains: [],
} as unknown as LiveShow;

// X-less on purpose: the upload has to address the nominee by slug when there is no handle.
const speaker: LiveSpeaker = {
  key: "siqi-chen-1a2b3c",
  slug: "siqi-chen-1a2b3c",
  profileId: "11111111-1111-4111-8111-111111111111",
  handle: null,
  name: "Siqi Chen",
  shortName: "Siqi",
  imageUrl: "",
  openCount: null,
  totalVotes: null,
};

const SIG = "22222222-2222-4222-8222-222222222222";
const SIG_ID = SIG;

function mount() {
  return renderShape({
    variant: "vote",
    entryKind: "nominate",
    speaker,
    show,
    existing: null,
    awaitsViewer: false,
    backHref: null,
    rallyState: parseFlowUrl({ podcast: show.slug, guest: speaker.slug as string, step: "comment" }),
  });
}

/**
 * The "Vote recorded" beat plays once per pair per session (a module-level set), so after the
 * first test the step goes straight to Rally. Either way the fan ends on Rally exactly once.
 */
async function reachRally() {
  await waitFor(() =>
    expect(push.mock.calls.length > 0 || screen.queryByRole("button", { name: "overlay done" }) !== null).toBe(true),
  );
  const overlay = screen.queryByRole("button", { name: "overlay done" });
  if (overlay) fireEvent.click(overlay);
  await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
}

beforeEach(() => {
  push.mockClear();
  prefetch.mockClear();
  toastError.mockClear();
  castVoteAction.mockReset();
  saveVoteCommentAction.mockReset();
  uploadVoiceRecording.mockReset();
  castVoteAction.mockResolvedValue(voted(speaker));
  jest.mocked(noteFlowWrite).mockClear();
});

/*
 * VIDEO FIRST (2026-10-07, C2, items 17 and 18). Shape opens on the recorder; the camera
 * only starts when the fan presses record (the panel's idle state). "Why video?" is a
 * quiet disclosure under it.
 */
describe("CommentStepIsland: Shape opens on video", () => {
  it("selects Record when no mode is asked for", async () => {
    mount();
    expect(screen.getByRole("tab", { name: /record a video/i })).toHaveAttribute("aria-selected", "true");
    // The panel loads through next/dynamic, so it arrives a tick later.
    expect(await screen.findByRole("button", { name: "finish recording" })).toBeInTheDocument();
  });

  it("adds nothing under the video box: the reason for video lives inside it (VoiceRecordPanel)", () => {
    mount();
    expect(screen.queryByText("Why video?")).toBeNull();
    expect(document.querySelector("details")).toBeNull();
  });
});

describe("CommentStepIsland: a video recorded on a fresh vote", () => {
  it("is uploaded against the signature the vote just created", async () => {
    uploadVoiceRecording.mockResolvedValue({ ok: true });
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));

    await reachRally();
    expect(castVoteAction).toHaveBeenCalledTimes(1);
    expect(uploadVoiceRecording).toHaveBeenCalledWith(
      expect.objectContaining({ podcastId: show.id, nominee: speaker.slug, signatureId: SIG, mediaType: "video" }),
    );
  });

  it("keeps the fan on the step when the upload fails, and a retry uploads without voting again", async () => {
    uploadVoiceRecording.mockResolvedValueOnce({ ok: false, reason: "Upload init failed (500)" });
    uploadVoiceRecording.mockResolvedValueOnce({ ok: true });
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "overlay done" })).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByRole("button", { name: "Add your voice" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));
    await reachRally();
    expect(castVoteAction).toHaveBeenCalledTimes(1);
    expect(uploadVoiceRecording).toHaveBeenCalledTimes(2);
  });

  it("is not uploaded when the fan chooses Skip for now", async () => {
    mount();

    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));

    await reachRally();
    expect(castVoteAction).toHaveBeenCalledTimes(1);
    expect(uploadVoiceRecording).not.toHaveBeenCalled();
  });
});

/**
 * The voice step (already voted) refused to upload for a guest with no X handle: it addressed
 * the video routes by handle only, though both routes resolve a profile slug.
 */
describe("CommentStepIsland: the voice step for a guest with no X handle", () => {
  it("uploads the recording, addressing the guest by slug", async () => {
    uploadVoiceRecording.mockResolvedValue({ ok: true });
    renderShape({
      variant: "voice",
      entryKind: "voted",
      speaker,
      show,
      existing: { id: SIG, inviteCode: null, signatureNumber: 3, comment: null },
      awaitsViewer: false,
      backHref: null,
      rallyState: parseFlowUrl({ podcast: show.slug, guest: speaker.slug as string, step: "comment" }),
    });

    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(uploadVoiceRecording).toHaveBeenCalledWith(
      expect.objectContaining({ podcastId: show.id, nominee: speaker.slug, signatureId: SIG }),
    );
    expect(toastError).not.toHaveBeenCalled();
  });
});

describe("CommentStepIsland: the vote shows at once", () => {
  it("plays the beat while the action runs, and rolls it back with the action's message when it fails", async () => {
    let answer: (value: unknown) => void = () => {};
    castVoteAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderShape(
      {
        variant: "vote",
        entryKind: "quick",
        speaker: { ...speaker, key: "optimistic", slug: "optimistic-1a2b3c" },
        show,
        existing: null,
        awaitsViewer: false,
        backHref: null,
        rallyState: parseFlowUrl({ podcast: show.slug, guest: "optimistic-1a2b3c", step: "comment" }),
      },
      { mode: "write" },
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(await screen.findByRole("button", { name: "overlay done" })).toBeInTheDocument();
    answer({ success: false, message: "We couldn't record your vote. Please try again.", error: "vote_failed" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "overlay done" })).not.toBeInTheDocument());
    expect(toastError).toHaveBeenCalledWith("We couldn't record your vote. Please try again.");
    expect(push).not.toHaveBeenCalled();
  });
});

/**
 * Each test names its own guest: the "Vote recorded" beat plays once per pair, and Rally's
 * prefetch once per href, per document (module state).
 */
function mountPair(slug: string, variant: "vote" | "voice" = "vote") {
  const who: LiveSpeaker = { ...speaker, key: slug, slug };
  renderShape(
    {
      variant,
      entryKind: variant === "vote" ? "quick" : "voted",
      speaker: who,
      show,
      existing: variant === "vote" ? null : { id: SIG, inviteCode: null, signatureNumber: 3, comment: null },
      awaitsViewer: false,
      backHref: null,
      rallyState: parseFlowUrl({ podcast: show.slug, guest: slug, step: "comment" }),
    },
    { mode: "write" },
  );
  return who;
}

const settle = (ms = 0) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

/* The exits' write mark (`flowExit.ts`): a write the server took marks history; a refusal does not. */
describe("CommentStepIsland: the flow's write mark", () => {
  it("is set once when the vote lands", async () => {
    mountPair("mark-vote-1a2b3c");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(noteFlowWrite).toHaveBeenCalledTimes(1));
    expect(castVoteAction).toHaveBeenCalledTimes(1);
  });

  it("is not set when the vote is refused", async () => {
    castVoteAction.mockResolvedValue({ success: false, data: null, message: "We couldn't record your vote. Please try again.", error: "vote_failed" });
    mountPair("mark-refused-1a2b3c");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("We couldn't record your vote. Please try again."));
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });

  it("is not set when the vote asks for a sign-in; the sign-in itself sets it", async () => {
    castVoteAction.mockResolvedValue({ success: false, data: null, message: "Sign in to vote.", error: "sign_in" });
    mountPair("mark-sign-in-1a2b3c");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByTestId("sign-in-dialog");
    expect(noteFlowWrite).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "signed in" }));
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByTestId("sign-in-dialog")).toBeNull());
  });

  it("is not set when the sign-in sheet is closed", async () => {
    castVoteAction.mockResolvedValue({ success: false, data: null, message: "Sign in to vote.", error: "sign_in" });
    mountPair("mark-closed-1a2b3c");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByTestId("sign-in-dialog");
    fireEvent.click(screen.getByRole("button", { name: "close sign-in" }));
    await waitFor(() => expect(screen.queryByTestId("sign-in-dialog")).toBeNull());
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });

  it("is set once when the words are saved on the existing vote", async () => {
    saveVoteCommentAction.mockResolvedValue({ success: true, data: null, message: "Saved." });
    mountPair("mark-words-1a2b3c", "voice");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "He would be a great guest." } });
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(saveVoteCommentAction).toHaveBeenCalledWith(expect.objectContaining({ signatureId: SIG, comment: "He would be a great guest." }));
    expect(castVoteAction).not.toHaveBeenCalled();
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is not set when saving the words fails", async () => {
    saveVoteCommentAction.mockResolvedValue({ success: false, data: null, message: "Couldn't save your voice.", error: "comment_failed" });
    mountPair("mark-words-failed-1a2b3c", "voice");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "He would be a great guest." } });
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Couldn't save your voice."));
    expect(push).not.toHaveBeenCalled();
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });
});

/* Rally, prefetched whole once its URL is known (`useNextStepPrefetch`, page.md §11). */
describe("CommentStepIsland: Rally's prefetch", () => {
  it("prefetches nothing before the vote, then Rally with the new vote's id once it lands", async () => {
    const slug = "prefetch-vote-1a2b3c";
    const who = mountPair(slug);
    castVoteAction.mockResolvedValue(voted(who));
    // Past the hook's beat (200 ms without requestIdleCallback): nothing is known yet.
    await settle(300);
    expect(prefetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByRole("button", { name: "overlay done" });
    const rally = flowHref({ ...parseFlowUrl({ podcast: show.slug, guest: slug, step: "comment" }), step: "rally", door: false, sig: SIG });
    expect(rally).toMatch(/^\/nominate\/rally\?/);
    expect(rally).toContain(`sig=${SIG}`);
    await waitFor(() => expect(prefetch).toHaveBeenCalledTimes(1));
    expect(prefetch).toHaveBeenCalledWith(rally, { kind: "full" });
    await settle(300);
    expect(prefetch).toHaveBeenCalledTimes(1);
  });
});
