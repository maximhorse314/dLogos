import React from "react";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mapRssToV3Episodes } from "../v3DataMappers";
import { V3LatestEpisodes } from "../V3LatestEpisodes";
import type { RssEpisode } from "@/interfaces/podcast";

jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: ({ episodeId }: { episodeId: string }) => (
    <div data-testid="save-heart" data-episode-id={episodeId} />
  ),
}));

// V3SectionHeader hides the subtitle when "stuck" (rect.top < 47px in jsdom all
// elements return top=0, so it defaults to stuck). Return a large top so the
// header renders in its normal (non-stuck) state.
beforeEach(() => {
  jest.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    top: 200, bottom: 400, left: 0, right: 0, width: 0, height: 200, x: 0, y: 200,
    toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => jest.restoreAllMocks());

// V3LatestEpisodes reads the processed-episodes list through TanStack useQuery, so it needs a
// QueryClient. That fetch is incidental to these tests: answer it with a non-ok response
// (the queryFn maps that to []).
function renderWithQueryClient(ui: React.ReactElement) {
  global.fetch = jest.fn().mockResolvedValue({ ok: false }) as unknown as typeof fetch;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const rssEpisode = (overrides: Partial<RssEpisode> = {}): RssEpisode => ({
  guid: "guid-1",
  title: "Ep. 001 - The First of Many",
  description: "A first episode",
  date_published: "2025-09-11T04:38:36+00:00",
  duration: 3285,
  audio_url: "https://cdn.example.com/ep1.mp3",
  image_url: "https://cdn.example.com/ep1.png",
  ...overrides,
});

describe("mapRssToV3Episodes slug passthrough", () => {
  test("carries the DB episode slug through to V3Episode", () => {
    const mapped = mapRssToV3Episodes([rssEpisode({ slug: "ep-001-the-first-of-many" })]);
    expect(mapped[0].slug).toBe("ep-001-the-first-of-many");
  });

  test("defaults slug to null for live-parsed (unsynced) episodes", () => {
    const mapped = mapRssToV3Episodes([rssEpisode()]);
    expect(mapped[0].slug).toBeNull();
  });
});

describe("V3LatestEpisodes episode-page links", () => {
  test("links the card to the episode page when podcastSlug and episode slug are present", () => {
    renderWithQueryClient(
      <V3LatestEpisodes
        podcastId="pod-1"
        podcastSlug="my-pod"
        initialEpisodes={[rssEpisode({ slug: "ep-001-the-first-of-many" })]}
      />
    );
    const link = screen.getByRole("link", { name: /Ep\. 001 - The First of Many/ });
    expect(link).toHaveAttribute("href", "/podcasts/my-pod/episodes/ep-001-the-first-of-many");
  });

  test("renders no episode-page link when the episode has no slug (unsynced feed)", () => {
    renderWithQueryClient(
      <V3LatestEpisodes
        podcastId="pod-1"
        podcastSlug="my-pod"
        initialEpisodes={[rssEpisode()]}
      />
    );
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("V3LatestEpisodes favorite hearts", () => {
  test("renders a heart bound to the DB id when the episode is synced", () => {
    renderWithQueryClient(
      <V3LatestEpisodes
        podcastId="pod-1"
        podcastSlug="my-pod"
        initialEpisodes={[rssEpisode({ slug: "ep-1-slug", id: "uuid-1" })]}
      />
    );
    expect(screen.getByTestId("save-heart")).toHaveAttribute("data-episode-id", "uuid-1");
  });

  test("no heart for live-parsed episodes without a DB id", () => {
    renderWithQueryClient(
      <V3LatestEpisodes podcastId="pod-1" podcastSlug="my-pod" initialEpisodes={[rssEpisode()]} />
    );
    expect(screen.queryByTestId("save-heart")).toBeNull();
  });
});
