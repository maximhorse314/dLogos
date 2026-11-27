import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { AddPodcastModal } from "@/components/podcast/AddPodcastModal";

const mockToast = toast as unknown as { success: jest.Mock; error: jest.Mock; warning: jest.Mock };

/**
 * Add New Podcast posts to /admin's route with the session token, and an error status with no
 * JSON body (the 405 develop answered before this route existed) reaches the admin as
 * "Failed to add podcast (HTTP <status>)", never as the parser's "Unexpected end of JSON input".
 */

jest.mock("sonner", () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));
jest.mock("@/hooks/useAccessToken", () => ({ useAccessToken: () => ({ accessToken: "token-1" }) }));
jest.mock("@/utils/clipboard", () => ({ copyText: jest.fn() }));

function fillAndSubmit() {
  fireEvent.change(screen.getByLabelText(/podcast name/i), { target: { value: "The Test Show" } });
  fireEvent.change(screen.getByLabelText(/description/i), { target: { value: "A show for tests." } });
  fireEvent.change(screen.getByLabelText(/cover image/i), { target: { value: "https://example.com/art.png" } });
  const category = screen.getByPlaceholderText(/add a category/i);
  fireEvent.change(category, { target: { value: "Technology" } });
  // The category's own add button (the input adds on keypress, which jsdom does not synthesize).
  fireEvent.click(category.parentElement!.querySelector("button")!);
  fireEvent.submit(screen.getByPlaceholderText(/enter podcast name/i).closest("form")!);
}

describe("AddPodcastModal submit", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("posts to /admin's route with the bearer token", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 201, json: async () => ({ success: true, data: { podcast_url: "https://dlogos.xyz/podcasts/the-test-show" } }) });
    render(<AddPodcastModal open onOpenChange={jest.fn()} />);
    fillAndSubmit();

    await waitFor(() => expect(mockToast.success).toHaveBeenCalledWith("Podcast added!", expect.anything()));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v2/admin/podcasts");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer token-1");
  });

  it("names the HTTP status when the reply has no JSON body", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 405, json: async () => { throw new SyntaxError("Unexpected end of JSON input"); } });
    render(<AddPodcastModal open onOpenChange={jest.fn()} />);
    fillAndSubmit();

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("Error", { description: "Failed to add podcast (HTTP 405)" }),
    );
    expect(mockToast.success).not.toHaveBeenCalled();
  });

  it("shows the route's own sentence on a refusal", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ success: false, error: "A podcast with this iTunes ID already exists" }) });
    render(<AddPodcastModal open onOpenChange={jest.fn()} />);
    fillAndSubmit();

    await waitFor(() =>
      expect(mockToast.error).toHaveBeenCalledWith("Error", { description: "A podcast with this iTunes ID already exists" }),
    );
  });
});
