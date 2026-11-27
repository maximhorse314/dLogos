import React from "react";
import { render, screen } from "@testing-library/react";
import { EpisodeActivitySections } from "../EpisodeActivitySections";

const episode = {
  id: "e1",
  slug: "ep-1",
  title: "Ep One",
  image_url: null,
  podcast: { slug: "pod", name: "Pod", image_url: null },
};

jest.mock("@/hooks/episodeApi", () => ({
  episodePublicFetch: jest.fn(),
}));
jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({
    data: {
      favorites: [{ created_at: "2026-07-01", episode }],
      ratings: [],
      notes: [
        { content: "Banger point here", timestamp_ms: 754_000, created_at: "2026-07-01", episode },
        { content: "General thought", timestamp_ms: null, created_at: "2026-07-01", episode },
      ],
    },
  }),
}));

test("notes section lists comments; timestamped notes deep-link with ?t=", () => {
  render(<EpisodeActivitySections profileId="p1" />);
  expect(screen.getAllByText(/episode comments/i).length).toBeGreaterThan(0);
  expect(screen.getByText("Banger point here")).toBeInTheDocument();
  const chip = screen.getByRole("link", { name: /12:34/ });
  expect(chip).toHaveAttribute("href", "/podcasts/pod/episodes/ep-1?t=754");
  expect(screen.getByText("General thought")).toBeInTheDocument();
});
