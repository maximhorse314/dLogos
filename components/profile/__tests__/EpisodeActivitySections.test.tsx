import React from "react";
import { render } from "@testing-library/react";
import { EpisodeActivitySections } from "../EpisodeActivitySections";

jest.mock("@/hooks/episodeApi", () => ({
  episodePublicFetch: jest.fn(),
}));
jest.mock("swr", () => ({
  __esModule: true,
  default: () => ({
    data: {
      favorites: [
        {
          created_at: "2026-07-01",
          episode: {
            id: "e1",
            slug: "ep-1",
            title: "Ep One",
            image_url: null,
            podcast: { slug: "pod", name: "Pod", image_url: null },
          },
        },
      ],
      ratings: [],
      notes: [],
    },
  }),
}));

// Favorites/watchlist moved into the profile favorites card's Episodes
// quadrant (FanProfileView) — with only favorites in the activity payload this
// component renders nothing.
test("renders nothing when only favorites exist (shelf moved to favorites card)", () => {
  const { container } = render(<EpisodeActivitySections profileId="p1" />);
  expect(container).toBeEmptyDOMElement();
});
