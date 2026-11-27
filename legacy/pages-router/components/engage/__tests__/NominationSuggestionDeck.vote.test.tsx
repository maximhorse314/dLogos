// The deck is the vote chokepoint for both the Engage post-vote step and the
// onboarding aha step. It must post the nominee's SLUG when there is one:
// guest identity is canonical on profiles.slug, and an X-less nominee has no
// handle at all — dropping the slug made speakerIdentifier() return null, so
// the POST threw before it left the browser and the vote was silently lost.
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({
    userInfo: { email: "fan@example.com", first_name: "Fan" },
    userSignedIn: true,
  }),
}));
// Canvas-rendered share card — irrelevant to the vote path.
jest.mock("@/components/share/ShareImagePreview", () => ({
  ShareImagePreview: () => null,
}));
// "Why it matters" comment fetch.
jest.mock("swr", () => ({ __esModule: true, default: () => ({ data: null }) }));
jest.mock("sonner", () => ({ toast: { error: jest.fn(), success: jest.fn() } }));
// Imports utils/auth, which constructs a Supabase client at module load.
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn().mockResolvedValue({ alreadySigned: false }),
}));

import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { NominationSuggestionDeck } from "@/components/engage/NominationSuggestionDeck";
import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import type { HottestNomination } from "@/hooks/useHottestNominees";

const postMock = postNominationSignature as jest.Mock;

const PODCAST = {
  id: "pod-tucker",
  name: "The Tucker Carlson Show",
  slug: "the-tucker-carlson-show",
  image_url: null,
};

const nomination = (nominee: Partial<HottestNomination["nominee"]>, xHandle: string | null) =>
  ({
    nominee_profile_id: nominee?.id ?? "",
    x_handle: xHandle,
    signatures_count: 3,
    signatures_count_period: 0,
    votes_count: 3,
    votes_count_period: 0,
    podcast_count: 1,
    first_signed_at: "2026-01-01T00:00:00Z",
    latest_signed_at: "2026-01-02T00:00:00Z",
    top_podcast_id: PODCAST.id,
    nominee: {
      id: "jlc-id",
      slug: null,
      x_handle: xHandle,
      first_name: "Jamie",
      last_name: "Lee Curtis",
      image_url: null,
      bio: null,
      ...nominee,
    },
    podcast: PODCAST,
  }) as HottestNomination;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("NominationSuggestionDeck — casting a vote", () => {
  it("posts an X-less nominee by slug instead of dropping the vote", async () => {
    render(
      <NominationSuggestionDeck
        nominations={[nomination({ slug: "jamie-lee-curtis-d23bfd" }, null)]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(postMock.mock.calls[0][0].speaker).toEqual(
      expect.objectContaining({ slug: "jamie-lee-curtis-d23bfd" }),
    );
  });

  it("still posts by handle for a nominee that predates slugs", async () => {
    render(
      <NominationSuggestionDeck
        nominations={[nomination({ id: "bob-id", slug: null, first_name: "Bob" }, "@bob")]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^vote$/i }));

    await waitFor(() => expect(postMock).toHaveBeenCalledTimes(1));
    expect(postMock.mock.calls[0][0].speaker).toEqual(
      expect.objectContaining({ x_handle: "@bob" }),
    );
  });
});
