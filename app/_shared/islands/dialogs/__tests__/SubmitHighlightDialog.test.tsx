import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SubmitHighlightDialog } from "../SubmitHighlightDialog";

/**
 * The shared submit dialog sends the Pages `SubmitHighlightModal`'s body through
 * the `submitHighlight` Server Action, with the page's placement flags (a
 * podcast page's defaults; a nomination page's handle + `show_on_nomination`).
 */

const toast = jest.fn();
jest.mock("@/components/ui/use-toast", () => ({ toast: (...args: unknown[]) => toast(...args) }));
jest.mock("@/app/(app)/_components/shell/islands/LazyToaster", () => ({ LazyToaster: () => null }));
const fetchMock = jest.fn();
jest.mock("../dialogActions", () => ({ submitHighlight: (...a: unknown[]) => fetchMock(...a) }));

beforeEach(() => {
  toast.mockClear();
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ success: true, data: { id: "m1" }, message: "Your highlight has been added successfully." });
  // jsdom doesn't implement it; the scroll lock restores the position on close.
  window.scrollTo = jest.fn() as unknown as typeof window.scrollTo;
});

function submitWith(url: string) {
  // The form renders twice (desktop modal + mobile drawer); either submits.
  fireEvent.change(screen.getAllByPlaceholderText("https://x.com/... or YouTube link")[0], { target: { value: url } });
  fireEvent.click(screen.getAllByRole("button", { name: "Submit Highlight" })[0]);
}

describe("SubmitHighlightDialog", () => {
  it("posts a podcast page's highlight with the default placement, then refreshes and closes", async () => {
    const onClose = jest.fn();
    const onSuccess = jest.fn();
    render(<SubmitHighlightDialog onClose={onClose} onSuccess={onSuccess} podcastId="pod-1" podcastName="The Show" />);

    submitWith(" https://youtu.be/abc ");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toEqual({
      podcast_id: "pod-1",
      asset_url: "https://youtu.be/abc",
      asset_type: "media",
      show_on_podcast: true,
      show_on_speaker: false,
      show_on_nomination: false,
    });
    expect(onSuccess).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Highlight submitted!" }));
  });

  it("carries a nomination page's guest and placement", async () => {
    render(
      <SubmitHighlightDialog onClose={jest.fn()} podcastId="pod-1" podcastName="The Show" speakerSlug="guest-1a2b3c" showOnPodcast={false} showOnNomination />,
    );

    submitWith("https://x.com/p/1");

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toMatchObject({
      speaker: "guest-1a2b3c",
      show_on_podcast: false,
      show_on_nomination: true,
    });
  });

  it("keeps the dialog open and says so when the submit fails", async () => {
    fetchMock.mockResolvedValue({ success: false, message: "Failed to submit highlight. Please try again.", error: "status_500" });
    const onClose = jest.fn();
    render(<SubmitHighlightDialog onClose={onClose} podcastId="pod-1" podcastName="The Show" />);

    submitWith("https://x.com/p/1");

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(onClose).not.toHaveBeenCalled();
  });
});
