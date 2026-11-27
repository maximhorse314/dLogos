import "@testing-library/jest-dom";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";

/**
 * The video step is one box. Before a take it says why a video is worth
 * recording and offers ONE control; the camera, the count-in, the recording
 * and the kept take all happen inside the same box. There is no audio-only
 * option. The recorder used to open a camera with nothing to start it (its
 * controls were meant to live in a host that never wired them), so these
 * tests also pin the record → stop → kept path end to end.
 */

type Status = "idle" | "requesting_permission" | "ready" | "recording" | "stopped" | "error";

const rec = {
  status: "idle" as Status,
  duration: 0,
  stream: null as MediaStream | null,
  error: null as Error | null,
  requestPermission: jest.fn(async () => true),
  startRecording: jest.fn(),
  stopRecording: jest.fn(),
  resetRecording: jest.fn(),
  previewRef: { current: null },
};
let onRecordingComplete: ((blob: Blob) => void) | undefined;

jest.mock("@/hooks/useMediaRecorder", () => ({
  useMediaRecorder: (opts: { mode: string; onRecordingComplete?: (blob: Blob) => void }) => {
    expect(opts.mode).toBe("video");
    onRecordingComplete = opts.onRecordingComplete;
    return rec;
  },
}));

// The words come from the audio-only take recorded beside the video (`useAudioTake`), never the video bytes.
const audio = new Blob(["voice"], { type: "audio/webm" });
const transcribe = jest.fn(async (_audio: Blob) => "what I said");
jest.mock("@/app/_shared/media/transcribe", () => ({
  useAudioTake: () => async () => audio,
  transcribeRecording: (a: Blob) => transcribe(a),
}));

import { VoiceRecordPanel } from "../islands/VoiceRecordPanel";

beforeAll(() => {
  // jsdom has no object URLs.
  URL.createObjectURL = jest.fn(() => "blob:take");
  URL.revokeObjectURL = jest.fn();
});

beforeEach(() => {
  jest.useFakeTimers();
  rec.status = "idle";
  rec.duration = 0;
  rec.error = null;
  rec.requestPermission.mockClear();
  rec.startRecording.mockClear();
  rec.stopRecording.mockClear();
  rec.resetRecording.mockClear();
  transcribe.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
});

function panel(props: Partial<React.ComponentProps<typeof VoiceRecordPanel>> = {}) {
  const onRecordingChange = jest.fn();
  const onTranscript = jest.fn();
  const view = render(
    <VoiceRecordPanel recording={null} onRecordingChange={onRecordingChange} onTranscript={onTranscript} {...props} />,
  );
  return { ...view, onRecordingChange, onTranscript };
}

describe("VoiceRecordPanel", () => {
  it("shows the video box with why a video is worth it, and one control", () => {
    panel();
    const stage = document.querySelector("[data-video-stage]");
    expect(stage).not.toBeNull();
    expect(stage).toHaveAttribute("data-video-stage", "idle");
    expect(stage).toHaveTextContent(/featured/i);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Start recording" })).toBeInTheDocument();
    expect(screen.queryByText(/audio/i)).toBeNull();
  });

  it("opens the camera, counts in, then records", () => {
    const { rerender, onRecordingChange, onTranscript } = panel();
    fireEvent.click(screen.getByRole("button", { name: "Start recording" }));
    expect(rec.requestPermission).toHaveBeenCalledTimes(1);

    rec.status = "requesting_permission";
    rerender(<VoiceRecordPanel recording={null} onRecordingChange={onRecordingChange} onTranscript={onTranscript} />);
    expect(screen.getByText("Opening your camera")).toBeInTheDocument();

    rec.status = "ready";
    rerender(<VoiceRecordPanel recording={null} onRecordingChange={onRecordingChange} onTranscript={onTranscript} />);
    expect(document.querySelector("[data-video-count]")).toHaveTextContent("3");
    expect(rec.startRecording).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(rec.startRecording).toHaveBeenCalledTimes(1);
  });

  it("stops on the stop button and keeps the take, with what was said as text", async () => {
    rec.status = "recording";
    rec.duration = 12;
    const { onRecordingChange, onTranscript } = panel();
    expect(screen.getByText("0:12")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    expect(rec.stopRecording).toHaveBeenCalledTimes(1);

    const blob = new Blob(["clip"], { type: "video/webm" });
    await act(async () => {
      onRecordingComplete?.(blob);
    });
    expect(onRecordingChange).toHaveBeenCalledWith({ blob, mediaType: "video" });
    expect(transcribe).toHaveBeenCalledWith(audio);
    expect(onTranscript).toHaveBeenCalledWith("what I said");
  });

  it("plays a kept take back in the box and offers a retake", () => {
    const take = { blob: new Blob(["clip"], { type: "video/webm" }), mediaType: "video" as const };
    const { onRecordingChange } = panel({ recording: take });
    expect(document.querySelector("[data-video-stage]")).toHaveAttribute("data-video-stage", "take");
    expect(screen.getByText("Video ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retake" }));
    expect(onRecordingChange).toHaveBeenCalledWith(null);
    expect(rec.requestPermission).toHaveBeenCalledTimes(1);
  });

  it("says when the camera did not open, and lets the fan try again", () => {
    rec.status = "error";
    rec.error = new Error("Permission denied");
    panel();
    expect(screen.getByText(/camera didn.t open/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(rec.requestPermission).toHaveBeenCalledTimes(1);
  });
});

/**
 * Sending the take (BLD-2572): fans missed the button's greyed label, so the box
 * itself says what is happening, phase by phase, and Retake waits.
 */
describe("VoiceRecordPanel: while the take is sent", () => {
  const take = { blob: new Blob(["clip"], { type: "video/webm" }), mediaType: "video" as const };

  it("covers the clip with the uploading phase and locks Retake", () => {
    panel({ recording: take, busy: "uploading" });
    expect(document.querySelector("[data-video-busy]")).toHaveAttribute("data-video-busy", "uploading");
    expect(document.querySelector("[data-video-busy]")).toHaveTextContent("Uploading your video...");
    expect(screen.getByRole("button", { name: /retake/i })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Uploading your video...");
  });

  it("says processing can take up to a minute, and names audio as audio", () => {
    panel({ recording: { ...take, mediaType: "audio" }, busy: "processing" });
    expect(document.querySelector("[data-video-busy]")).toHaveTextContent("Processing your audio. This can take up to a minute.");
  });

  it("clears the layer when nothing is being sent, and Retake works again", () => {
    const { rerender, onRecordingChange, onTranscript } = panel({ recording: take, busy: "processing" });
    rerender(<VoiceRecordPanel recording={take} busy={null} onRecordingChange={onRecordingChange} onTranscript={onTranscript} />);
    expect(document.querySelector("[data-video-busy]")).toBeNull();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: /retake/i })).toBeEnabled();
  });
});
