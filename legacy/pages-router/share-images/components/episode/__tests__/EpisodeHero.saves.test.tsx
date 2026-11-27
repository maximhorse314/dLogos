import React from "react";
import { render, screen } from "@testing-library/react";
import { EpisodeHero } from "../EpisodeHero";

jest.mock("@/components/episode/EpisodeSaveButton", () => ({
  EpisodeSaveButton: ({ kind, surface }: { kind: string; surface: string }) => (
    <div data-testid={`save-${kind}`} data-surface={surface} />
  ),
}));
jest.mock("@/hooks/useEpisodeComments", () => ({
  useEpisodeComments: () => ({ comments: { comments: [] } }),
}));
// useShare's import chain constructs a Supabase client at module load.
jest.mock("../ShareMomentButton", () => ({
  ShareMomentButton: () => <div data-testid="share-moment" />,
}));
jest.mock("../../../../../../components/episode/EpisodeWaveformPlayer", () => ({
  EpisodeWaveformPlayer: () => <div data-testid="player" />,
}));

const data: any = {
  episode: {
    id: "uuid-1",
    title: "Ep",
    description: "",
    image_url: null,
    audio_url: "https://a/x.mp3",
    date_published: null,
    duration_seconds: 60,
    slug: "ep",
  },
  podcast: { id: "p", slug: "pod", name: "Pod", image_url: null },
  rating: { average: null, count: 0 },
  reviews: [],
  campaignGuest: null,
  takeaways: [],
  chapters: [],
  stats: { favorites: 3, watchlist: 1, notes: 0 },
};

test("hero mounts favorite + watchlist pills on the episode_hero surface", () => {
  render(<EpisodeHero data={data} />);
  expect(screen.getByTestId("save-favorite")).toHaveAttribute("data-surface", "episode_hero");
  expect(screen.getByTestId("save-watchlist")).toHaveAttribute("data-surface", "episode_hero");
});
