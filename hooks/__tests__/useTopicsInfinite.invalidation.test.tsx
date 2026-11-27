import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, act } from "@testing-library/react";
import { useTopicsInfinite } from "../useTopicsInfinite";
import { topicsKeys } from "@/lib/queryKeys";

/**
 * Verifies the fix for a specific bug: a topic voted from the podcast page's
 * merged ("All") list left the per-type ("Topics"/"Questions") caches showing
 * the pre-vote count until their own staleTime/focus revalidation caught up —
 * because the vote mutation's `onSettled` only invalidated its OWN exact
 * query key, not the sibling lists the same topic also lives in.
 *
 * `useTopicsInfinite`'s mutations now invalidate every `topicsKeys.list(...)`
 * entry sharing the call's podcastId + speakerXHandle + speakerProfileId
 * (regardless of source/type/sort/accessToken) via a predicate — this proves
 * that predicate marks BOTH the merged and the per-type cache stale, while
 * leaving the hero preview (a different, deliberately-distinct entry) and a
 * different podcast's cache untouched.
 */

jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: () => ({ userSignedIn: true, userInfo: { id: "user-1" } }),
}));
jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: null, isLoading: false }),
}));
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: () => Promise.resolve(null),
}));

const PODCAST_ID = "p1";

function pageOf(topics: Array<{ id: string; votes_count: number; has_voted: boolean }>) {
  return {
    pages: [
      {
        topics: topics.map((t) => ({ ...t, title: "t", type: "statement" as const })),
        pagination: { page: 1, limit: 10, total_count: topics.length, total_pages: 1 },
      },
    ],
    pageParams: [1],
  };
}

describe("useTopicsInfinite — mutation invalidation covers sibling caches", () => {
  beforeEach(() => {
    global.fetch = jest.fn((url: string) => {
      if (typeof url === "string" && url.includes("/votes")) {
        return Promise.resolve({ ok: true, status: 204, json: async () => ({}) });
      }
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: { topics: [], pagination: { page: 1, limit: 10, total_count: 0, total_pages: 1 } },
        }),
      });
    }) as any;
  });

  it("invalidates the merged list AND the per-type list, but not the hero preview or another podcast's cache", async () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const mergedKey = topicsKeys.list(PODCAST_ID, { sort: "most_upvoted", accessToken: null });
    const statementKey = topicsKeys.list(PODCAST_ID, {
      type: "statement",
      sort: "most_upvoted",
      accessToken: null,
    });
    // A deliberately different view of the SAME topic (different source/sort)
    // — also a sibling this same call's scope must cover.
    const trendingKey = topicsKeys.list(PODCAST_ID, { sort: "trending", accessToken: null });
    // NOT a sibling: the hero's own distinct entry (index 2 is literally
    // "hero", never a `list` key's `source`).
    const heroKey = topicsKeys.hero(PODCAST_ID, null);
    // NOT a sibling: a different podcast entirely.
    const otherPodcastKey = topicsKeys.list("p2", { sort: "most_upvoted", accessToken: null });

    const seed = pageOf([{ id: "T1", votes_count: 0, has_voted: false }]);
    queryClient.setQueryData(mergedKey, seed);
    queryClient.setQueryData(statementKey, seed);
    queryClient.setQueryData(trendingKey, seed);
    queryClient.setQueryData(heroKey, [{ id: "T1", title: "t" }]);
    queryClient.setQueryData(otherPodcastKey, pageOf([]));

    const { result } = renderHook(
      () => useTopicsInfinite({ podcastId: PODCAST_ID, sort: "most_upvoted", enabled: false }),
      { wrapper },
    );

    await act(async () => {
      await result.current.upvoteTopic("T1");
    });

    expect(queryClient.getQueryState(mergedKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(statementKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(trendingKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(heroKey)?.isInvalidated).toBeFalsy();
    expect(queryClient.getQueryState(otherPodcastKey)?.isInvalidated).toBeFalsy();
  });
});
