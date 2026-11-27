import React from "react";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MoreEpisodesCarousel } from "../MoreEpisodesCarousel";

const mockFetch = jest.fn();
jest.mock("@/hooks/episodeApi", () => ({
  episodePublicFetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: () => <div data-testid="carousel-heart" />,
}));
// Embla needs real layout; plain containers are enough for behavior tests.
jest.mock("@/components/ui/carousel", () => ({
  Carousel: ({ children }: any) => <div>{children}</div>,
  CarouselContent: ({ children }: any) => <div>{children}</div>,
  CarouselItem: ({ children }: any) => <div>{children}</div>,
  CarouselPrevious: () => null,
  CarouselNext: () => null,
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const episodes = [
  { guid: "g1", id: "uuid-1", slug: "current-ep", title: "Current Ep", duration: 100 },
  { guid: "g2", id: "uuid-2", slug: "other-ep", title: "Other Ep", duration: 200, image_url: "https://img/2.jpg" },
  { guid: "g3", title: "Unsynced Ep", duration: 300 }, // no slug/id → not linkable
];

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockResolvedValue({ episodes, pagination: { has_more: false } });
});

test("renders linkable episodes, excluding the current one and unsynced items", async () => {
  wrap(
    <MoreEpisodesCarousel
      podcastId="pod-1"
      podcastSlug="my-pod"
      podcastName="My Pod"
      currentEpisodeId="uuid-1"
    />
  );
  const link = await screen.findByRole("link", { name: /other ep/i });
  expect(link).toHaveAttribute("href", "/podcasts/my-pod/episodes/other-ep");
  expect(screen.queryByText("Current Ep")).toBeNull();
  expect(screen.queryByText("Unsynced Ep")).toBeNull();
  expect(screen.getByText(/more from my pod/i)).toBeInTheDocument();
});

test("renders nothing when no other synced episodes exist", async () => {
  mockFetch.mockResolvedValue({
    episodes: [episodes[0]],
    pagination: { has_more: false },
  });
  const { container } = wrap(
    <MoreEpisodesCarousel
      podcastId="pod-1"
      podcastSlug="my-pod"
      podcastName="My Pod"
      currentEpisodeId="uuid-1"
    />
  );
  // The query settles (a state update) during the wait: inside act.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
  expect(mockFetch).toHaveBeenCalled();
  expect(container.textContent).toBe("");
});
