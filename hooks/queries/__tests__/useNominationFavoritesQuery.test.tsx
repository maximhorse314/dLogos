// A vote auto-favorites its nomination server-side, so the client can't know
// its cached list went stale. Combined with the localStorage seed + a 5-minute
// staleTime, a list cached moments before the vote was served as fresh and the
// new favorite stayed invisible for minutes. Every mount must revalidate.
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userInfo: { id: "fan-id" }, userSignedIn: true }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { useNominationFavoritesQuery } from "@/hooks/queries/useNominationFavoritesQuery";

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const FAVORITE = {
  id: "fav-1",
  profile_id: "fan-id",
  podcast_id: "pod-jre",
  nominee_profile_id: "guest-id",
  created_at: "2026-07-27T20:30:14Z",
  updated_at: "2026-07-27T20:30:14Z",
  podcast: { id: "pod-jre", name: "JRE", slug: "the-joe-rogan-experience", image_url: null },
  nominee: { id: "guest-id", slug: "jamie-lee-curtis-d23bfd", first_name: "Jamie", image_url: null },
};

beforeEach(() => {
  window.localStorage.clear();
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { favorites: [FAVORITE] } }),
  });
});

it("revalidates on mount even when a fresh empty list is cached locally", async () => {
  // What the sidebar writes when it loads before the user votes.
  window.localStorage.setItem(
    "tsq_cache:favorite-nominations:fan-id",
    JSON.stringify({ data: [], updatedAt: Date.now() }),
  );

  const { result } = renderHook(() => useNominationFavoritesQuery("fan-id"), {
    wrapper: wrapper(new QueryClient({ defaultOptions: { queries: { retry: false } } })),
  });

  await waitFor(() => expect(result.current.favorites).toHaveLength(1));
  expect(global.fetch).toHaveBeenCalled();
  expect(result.current.nominationItems[0].href).toBe(
    "/podcasts/the-joe-rogan-experience/guests/jamie-lee-curtis-d23bfd",
  );
});
