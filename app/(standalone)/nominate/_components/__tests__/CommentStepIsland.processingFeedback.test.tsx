import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { parseFlowUrl } from "../../_lib/state";

/**
 * BLD-2572: after "Add your voice" the only sign of the upload was the purple button
 * greying out with new words, and on Rally the success toast came and went at the top.
 * Now the step hands the phase to the video box (which draws it over the clip), the
 * button carries a spinner, the upload's success toast stays until the fan closes it,
 * and a recording earns one success message, not two.
 */

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, prefetch: jest.fn() }) }));
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { id: "fan-1", email: "fan@example.com" } }),
}));

const toastSuccess = jest.fn();
const toastError = jest.fn();
jest.mock("sonner", () => ({
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
    warning: jest.fn(),
  },
}));

// The real box drives the camera; this one hands up a take and shows the phase it was given.
jest.mock("../islands/VoiceRecordPanel", () => ({
  VoiceRecordPanel: ({ onRecordingChange, busy }: { onRecordingChange: (r: unknown) => void; busy?: string | null }) => (
    <div data-testid="box" data-busy={busy ?? ""}>
      <button
        type="button"
        onClick={() => onRecordingChange({ blob: new Blob(["clip"], { type: "video/webm" }), mediaType: "video" })}
      >
        finish recording
      </button>
    </div>
  ),
}));

const saveVoteCommentAction = jest.fn();
jest.mock("../../_lib/actions", () => ({
  saveVoteCommentAction: (...args: unknown[]) => saveVoteCommentAction(...args),
}));
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));
jest.mock("../islands/voteInBrowser", () => ({ afterVoteInBrowser: jest.fn(), referrerCode: () => null }));

type Phase = "uploading" | "processing";
let release: { uploaded: () => void; processed: (outcome: unknown) => void } = { uploaded: () => {}, processed: () => {} };
const uploadVoiceRecording = jest.fn(async ({ onPhase }: { onPhase: (p: Phase) => void }) => {
  onPhase("uploading");
  await new Promise<void>((resolve) => (release.uploaded = resolve));
  onPhase("processing");
  return new Promise((resolve) => (release.processed = resolve));
});
jest.mock("@/lib/nominate/voiceUpload", () => ({
  uploadVoiceRecording: (input: { onPhase: (p: Phase) => void }) => uploadVoiceRecording(input),
}));

// A signed-out visitor (the hint said so): the controls go once the step's data is published.
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ useViewer: () => ({ status: "out", viewer: null }) }));

import { renderShape } from "./shapeHarness";

const show = {
  key: "acquired",
  slug: "acquired",
  id: "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  name: "Acquired",
  imageUrl: "",
  totals: null,
  domains: [],
} as unknown as LiveShow;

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

function mountVoice(mode: "record" | "write" = "record") {
  return renderShape(
    {
      variant: "voice",
      entryKind: "voted",
      speaker,
      show,
      existing: { id: SIG, inviteCode: null, signatureNumber: 3, comment: null },
      awaitsViewer: false,
      backHref: null,
      rallyState: parseFlowUrl({ podcast: show.slug, guest: speaker.slug as string, step: "comment" }),
    },
    { mode },
  );
}

const box = () => screen.getByTestId("box");

beforeEach(() => {
  push.mockClear();
  toastSuccess.mockClear();
  toastError.mockClear();
  uploadVoiceRecording.mockClear();
  saveVoteCommentAction.mockReset();
  saveVoteCommentAction.mockResolvedValue({ success: true });
});

describe("CommentStepIsland: sending a recording", () => {
  it("hands each phase to the video box, spins the button, and clears when it lands", async () => {
    mountVoice();
    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));

    await waitFor(() => expect(box()).toHaveAttribute("data-busy", "uploading"));
    expect(screen.getByTestId("voice-busy-spinner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /uploading your recording/i })).toBeDisabled();

    await act(async () => release.uploaded());
    await waitFor(() => expect(box()).toHaveAttribute("data-busy", "processing"));
    expect(screen.getByRole("button", { name: /processing your recording/i })).toBeDisabled();

    await act(async () => release.processed({ ok: true, playbackId: "p" }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  });

  it("keeps the upload's success toast up until the fan closes it, and sends no second thank-you", async () => {
    mountVoice();
    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));
    await waitFor(() => expect(box()).toHaveAttribute("data-busy", "uploading"));
    await act(async () => release.uploaded());
    await act(async () => release.processed({ ok: true, playbackId: "p" }));

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("Video uploaded", {
      description: "It's live in Featured Videos.",
      duration: Infinity,
    });
  });

  it("clears the box and the spinner when the upload fails, and keeps the fan on the step", async () => {
    mountVoice();
    fireEvent.click(await screen.findByRole("button", { name: "finish recording" }));
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));
    await waitFor(() => expect(box()).toHaveAttribute("data-busy", "uploading"));
    await act(async () => release.uploaded());
    await act(async () => release.processed({ ok: false, reason: "We couldn't process the recording." }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(box()).toHaveAttribute("data-busy", "");
    expect(screen.queryByTestId("voice-busy-spinner")).toBeNull();
    expect(screen.getByRole("button", { name: "Add your voice" })).toBeEnabled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("CommentStepIsland: words only", () => {
  it("still thanks the fan, with the toast's normal timeout", async () => {
    mountVoice("write");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Because the timing is right." } });
    fireEvent.click(screen.getByRole("button", { name: "Add your voice" }));

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(uploadVoiceRecording).not.toHaveBeenCalled();
    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastSuccess).toHaveBeenCalledWith("Thanks for adding your voice.");
  });
});
