import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

// EmbeddedMediaItem is a presentational row that does not use these, but they
// run module-load side effects (Supabase client init) when the manager module
// is imported. Stub them so we can render the real row in isolation.
jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "test-token" }),
}));

import { EmbeddedMediaItem } from "../PodcastEmbeddedMediaManager";

function makeItem(overrides: Partial<PodcastEmbeddedMedia> = {}): PodcastEmbeddedMedia {
  return {
    id: "media-1",
    podcast_id: "pod-1",
    x_handle: null,
    asset_url: "https://x.com/dlogosxyz/status/123",
    description: null,
    status: "approved",
    order: 68,
    show_on_podcast: false,
    show_on_speaker: false,
    show_on_nomination: true,
    asset_type: "link",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("EmbeddedMediaItem — inline reorder box (BLD-2171)", () => {
  const baseProps = () => ({
    item: makeItem(),
    isProcessing: false,
    onMoveOrder: jest.fn(),
    onSetOrder: jest.fn(),
    onEdit: jest.fn(),
    onUpdateStatus: jest.fn(),
    onDelete: jest.fn(),
  });

  it("renders the order as an editable box (not a static badge)", () => {
    render(<EmbeddedMediaItem {...baseProps()} />);
    const input = screen.getByLabelText("Display order");
    expect(input).toBeEnabled();
    expect(input).toHaveValue(68);
  });

  it("fires onSetOrder(itemId, newOrder) when the number is edited and committed", async () => {
    const user = userEvent.setup();
    const props = baseProps();
    render(<EmbeddedMediaItem {...props} />);

    const input = screen.getByLabelText("Display order");
    await user.clear(input);
    await user.type(input, "12");
    fireEvent.blur(input);

    expect(props.onSetOrder).toHaveBeenCalledTimes(1);
    expect(props.onSetOrder).toHaveBeenCalledWith("media-1", 12);
  });

  it("does not fire onSetOrder when the order is left unchanged", async () => {
    const user = userEvent.setup();
    const props = baseProps();
    render(<EmbeddedMediaItem {...props} />);

    const input = screen.getByLabelText("Display order");
    await user.click(input);
    fireEvent.blur(input);

    expect(props.onSetOrder).not.toHaveBeenCalled();
  });

  it("disables the box while a reorder is in flight", () => {
    render(<EmbeddedMediaItem {...baseProps()} isProcessing />);
    expect(screen.getByLabelText("Display order")).toBeDisabled();
  });
});
