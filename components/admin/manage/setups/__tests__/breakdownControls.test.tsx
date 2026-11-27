import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The featured pick's breakdown state and its Generate button, read through the hub's resource
 * cache (`use(promise)` inside `HubBoundary`) over the hub-scoped Server Actions: a pending read
 * shows "Checking", a failed one says so with a re-check, Generate queues and re-reads.
 */
const status = jest.fn();
const request = jest.fn();
jest.mock("@/utils/auth", () => ({ getFEAccessToken: async () => "token" }));
jest.mock("@/app/_shared/admin/episodeActions", () => ({
  episodeBreakdownStatusAction: (...a: unknown[]) => status(...a),
  requestEpisodeBreakdownAction: (...a: unknown[]) => request(...a),
}));
jest.mock("@/app/_shared/admin/seedingActions", () => ({ featuredEpisodesForEditAction: jest.fn() }));
jest.mock("./../EpisodeSearchPicker", () => ({ EpisodeSearchPicker: () => null }));
jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

import { toast } from "sonner";
import { FeaturedEpisodePicker, GenerateBreakdownButton } from "../FeaturedEpisodePicker";

let n = 0;
const episode = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const ok = (data: unknown) => ({ success: true, data, error: null });

beforeEach(() => jest.clearAllMocks());

it("shows Checking while the read is pending, then the state, read with the hub's token", async () => {
  const id = episode();
  let answer: (v: unknown) => void = () => {};
  status.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  await act(async () => {
    render(<FeaturedEpisodePicker podcastId="p" picks={[{ id, title: "#1" }]} onChange={() => {}} breakdownControls="status" />);
  });
  expect(screen.getByText("Checking the breakdown…")).toBeInTheDocument();
  await act(async () => answer(ok({ transcript_status: "done", has_breakdown: true, jobs: [] })));
  expect(screen.getByText("Breakdown ready")).toBeInTheDocument();
  expect(status).toHaveBeenCalledWith("token", { episodeId: id });
});

it("a failed read is stated, and re-checking reads again", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  const id = episode();
  status.mockResolvedValueOnce({ success: false, data: null, error: "forbidden" }).mockResolvedValueOnce(ok({ transcript_status: "none", has_breakdown: false, jobs: [] }));
  await act(async () => {
    render(<FeaturedEpisodePicker podcastId="p" picks={[{ id, title: "#1" }]} onChange={() => {}} breakdownControls="status" />);
  });
  expect(screen.getByText(/Couldn’t check the breakdown/)).toBeInTheDocument();
  await act(async () => fireEvent.click(screen.getByLabelText("Check again")));
  expect(screen.getByText("No breakdown yet")).toBeInTheDocument();
});

it("Generate queues the breakdown and re-reads the state; hidden while a run is live", async () => {
  const id = episode();
  status.mockResolvedValueOnce(ok({ transcript_status: "none", has_breakdown: false, jobs: [] })).mockResolvedValueOnce(ok({ transcript_status: "running", has_breakdown: false, jobs: [{ job_type: "transcript", status: "running", error: null }] }));
  request.mockResolvedValue(ok({ queued: true, already: false }));
  await act(async () => {
    render(<GenerateBreakdownButton episodeId={id} />);
  });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Generate breakdown" })));
  await waitFor(() => expect(request).toHaveBeenCalledWith("token", { episodeId: id }));
  expect(toast.success).toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
  expect(status).toHaveBeenCalledTimes(2);
});
