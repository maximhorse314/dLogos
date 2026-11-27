import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, act } from "@testing-library/react";

// Mock the auth util so importing the hook doesn't drag in a real Supabase client.
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn(() => Promise.resolve("mock-token")),
}));

import { useNominationSignaturesInfinite } from "../useNominationSignatures";
import { guestPageKeys } from "@/lib/queryKeys";
import { DEFAULT_QUERY_OPTIONS } from "@/lib/queryConfig";

const PODCAST_ID = "pod-1";
const X_HANDLE = "saylor";

function pageOf(count: number, overrides: Partial<{ is_featured: boolean }> = {}) {
  return {
    pages: [
      {
        signatures: Array.from({ length: count }).map((_, i) => ({
          id: `sig-${i}`,
          podcast_id: PODCAST_ID,
          x_handle: `@${X_HANDLE}`,
          signer_id: null,
          first_name: "Test",
          last_name: "User",
          email: `t${i}@t.com`,
          display_name: "Test U.",
          is_public: true,
          comment: null,
          invite_code: `abc${i}`,
          referrer_code: null,
          is_featured: overrides.is_featured ?? false,
          shared: false,
          share_platform: null,
          created_at: new Date().toISOString(),
        })),
        pagination: { page: 1, limit: 6, total: count, totalPages: 1, hasMore: false },
      },
    ],
    pageParams: [1],
  };
}

const createWrapper = (queryClient: QueryClient) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: queryClient }, children);
  Wrapper.displayName = "TanstackTestWrapper";
  return Wrapper;
};

describe("useNominationSignaturesInfinite", () => {
  const mockFetch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockFetch.mockImplementation((url: string) => {
      if (typeof url === "string" && url.includes("/feature")) {
        return Promise.resolve({ ok: true, json: async () => ({ success: true }) });
      }
      // toggleFeature's cross-cache invalidate forces the ONE active query in
      // these tests ("all") to refetch immediately. Reflect the real server
      // truth it would return post-toggle, rather than an unrelated empty
      // page — an inactive sibling (no mounted observer) never refetches from
      // invalidate alone, so its optimistic flip is what these tests check.
      return Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            signatures: pageOf(1, { is_featured: true }).pages[0].signatures,
            pagination: { page: 1, limit: 6, total: 1, totalPages: 1, hasMore: false },
          },
        }),
      });
    });
    global.fetch = mockFetch as unknown as typeof fetch;
  });

  /**
   * getServerSideProps seeds "all" and "featured" directly onto their
   * Tanstack Query cache entries (guestPageKeys.nominationSignatures). Without
   * consuming that seed, the Featured tab has nothing to render until a
   * client-side fetch resolves — which is the bug this hook fixes. The hook
   * itself does no seeding; it just has to read whatever is already in the
   * cache under its own key without refetching it away.
   */
  it("reads an SSR-seeded cache entry without refetching it", () => {
    const queryClient = new QueryClient({ defaultOptions: DEFAULT_QUERY_OPTIONS });
    const key = guestPageKeys.nominationSignatures(PODCAST_ID, X_HANDLE, "featured");
    queryClient.setQueryData(key, pageOf(2, { is_featured: true }));

    const { result } = renderHook(
      () => useNominationSignaturesInfinite(PODCAST_ID, X_HANDLE, "featured"),
      { wrapper: createWrapper(queryClient) },
    );

    expect(result.current.signatures).toHaveLength(2);
    expect(result.current.total).toBe(2);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  /**
   * Flipping a signature's feature flag has to agree across all three lists
   * (all/featured/comments) since the same row can appear in more than one —
   * a booster who also commented shows up in "All" and "Comments" alike, and
   * a featured commenter is in all three.
   */
  it("toggleFeature flips is_featured in every sibling cache entry", async () => {
    const queryClient = new QueryClient({ defaultOptions: DEFAULT_QUERY_OPTIONS });
    const allKey = guestPageKeys.nominationSignatures(PODCAST_ID, X_HANDLE, "all");
    const featuredKey = guestPageKeys.nominationSignatures(PODCAST_ID, X_HANDLE, "featured");
    const commentsKey = guestPageKeys.nominationSignatures(PODCAST_ID, X_HANDLE, "comments");
    queryClient.setQueryData(allKey, pageOf(1));
    queryClient.setQueryData(featuredKey, pageOf(1));
    queryClient.setQueryData(commentsKey, pageOf(1));

    const { result } = renderHook(
      () => useNominationSignaturesInfinite(PODCAST_ID, X_HANDLE, "all"),
      { wrapper: createWrapper(queryClient) },
    );

    await act(async () => {
      await result.current.toggleFeature("sig-0");
    });

    for (const key of [allKey, featuredKey, commentsKey]) {
      const data = queryClient.getQueryData(key) as ReturnType<typeof pageOf>;
      expect(data.pages[0].signatures[0].is_featured).toBe(true);
    }
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/signatures/sig-0/feature"),
      expect.objectContaining({ method: "POST" }),
    );
  });
});
