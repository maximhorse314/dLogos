import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Podcast } from "@/interfaces/podcast";
import { ClaimModal } from "../ClaimModal";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { CLAIM_COPY } from "../data";

const push = jest.fn();
jest.mock("next/router", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/hooks/usePodcastNominationVotesCount", () => ({
  usePodcastNominationVotesCount: () => ({ count: 0, isLoading: false }),
}));
const capture = jest.fn();
jest.mock("@/utils/analytics", () => ({
  captureEvent: (...args: unknown[]) => capture(...args),
}));
jest.mock("@/components/ui/use-toast", () => ({ toast: jest.fn() }));

const podcast = {
  id: "pod-1",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-9e1ec162",
} as unknown as Podcast;

function renderModal(props: Partial<React.ComponentProps<typeof ClaimModal>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ClaimModal podcast={podcast} onClose={jest.fn()} {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  capture.mockClear();
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { pagination: { total_count: 0 } } }),
  }) as unknown as typeof fetch;
});

describe("ClaimModal mount location", () => {
  it("leads with why to claim, before anything is asked", () => {
    renderModal();
    const lead = screen.getByText(CLAIM_COPY.why);
    const body = lead.parentElement!;
    expect(body.firstElementChild).toBe(lead);
  });

  it("on /podcasters it offers the link to the show's page", () => {
    renderModal();
    expect(screen.getByText("View your podcast page")).toBeInTheDocument();
  });

  it("on the podcast page itself it does not link to the page the host is already on", () => {
    renderModal({ mountedOn: "podcast_page" });
    expect(screen.queryByText("View your podcast page")).toBeNull();
  });

  it("stamps the claim inquiry with where it was sent from", async () => {
    renderModal({ mountedOn: "podcast_page" });
    fireEvent.change(screen.getByLabelText("Your email address"), {
      target: { value: "host@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(capture).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.podcasters.claimSubmitted,
        expect.objectContaining({ method: "email", surface: "podcast_page_banner" }),
      ),
    );
  });

  it("keeps the /podcasters series intact: default surface is claim_modal", async () => {
    renderModal();
    fireEvent.change(screen.getByLabelText("Your email address"), {
      target: { value: "host@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(capture).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.podcasters.claimSubmitted,
        expect.objectContaining({ surface: "claim_modal" }),
      ),
    );
  });
});

describe("ClaimModal Cal embed theme", () => {
  afterEach(() => document.documentElement.classList.remove("dark"));

  it("tells Cal to render light on a light page", () => {
    renderModal();
    const frame = screen.getByTitle(/Book a call with/) as HTMLIFrameElement;
    expect(frame.src).toContain("theme=light");
  });

  it("tells Cal to render dark when the page is dark (the iframe cannot read our tokens)", () => {
    document.documentElement.classList.add("dark");
    renderModal();
    const frame = screen.getByTitle(/Book a call with/) as HTMLIFrameElement;
    expect(frame.src).toContain("theme=dark");
  });
});
