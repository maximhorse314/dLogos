// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo } from "react";
import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Topic } from "@/interfaces/podcast";
import { useAuthState } from "@/hooks/useAuthState";
import { useAccessToken } from "@/hooks/useAccessToken";
import { getFEAccessToken } from "@/utils/auth";
import { topicsKeys } from "@/lib/queryKeys";
import { DEFAULT_STALE_TIME_MS } from "@/lib/queryConfig";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseTopicsInfiniteOptions {
  podcastId: string;
  source?: "user" | "ai";
  type?: "statement" | "question";
  speakerXHandle?: string;
  /** Canonical speaker identity; the only one an X-less speaker has. */
  speakerProfileId?: string;
  sort?: "most_upvoted" | "trending" | "most_recent";
  trendingDays?: number;
  limit?: number;
  enabled?: boolean;
  /**
   * Defaults to the app-wide DEFAULT_STALE_TIME_MS (lib/queryConfig.ts), which
   * is what every other section hook now inherits from the QueryClient. This
   * one keeps an explicit option only because call sites genuinely override it;
   * the DEFAULT tracks the app's, rather than being a copy that stops moving
   * when that number does. Either way the page's no-polling model holds:
   * mutations invalidate, TanStack refetches on next access, never on a timer.
   */
  staleTime?: number;
  /** Defaults to true, matching the other podcast-page section hooks — a
   *  returning tab revalidates instead of waiting out the full staleTime.
   *  Set false for a call site that wants to opt out. */
  refetchOnWindowFocus?: boolean;
}

interface TopicsPage {
  topics: Topic[];
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseTopicsInfiniteReturn {
  /** Flattened topics from all loaded pages */
  topics: Topic[];
  /** Server-side total for the current filter (from the latest page) */
  totalCount: number;
  /** True on the very first fetch (no cache, no placeholder) */
  isLoading: boolean;
  /** True whenever any fetch is in flight (including background) */
  isFetching: boolean;
  /** True while the next page is being fetched after fetchNextPage() */
  isFetchingNextPage: boolean;
  /** Whether another page exists beyond the last loaded one */
  hasNextPage: boolean;
  /** Trigger loading the next page */
  fetchNextPage: () => void;
  /** Force refetch all pages */
  refetch: () => void;
  // Mutations
  upvoteTopic: (topicId: string) => Promise<boolean>;
  removeVote: (topicId: string) => Promise<boolean>;
  editTopic: (topicId: string, data: { title: string; description?: string | null }) => Promise<Topic | null>;
  deleteTopic: (topicId: string) => Promise<boolean>;
  toggleFeature: (topicId: string, nextFeatured: boolean) => Promise<boolean>;
  isVoting: boolean;
  isEditing: boolean;
  isDeleting: boolean;
}

// ─── Fetcher ─────────────────────────────────────────────────────────────────

async function fetchTopicsPage(
  url: string,
  accessToken: string | null,
): Promise<TopicsPage> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
  });

  if (!res.ok) {
    if (res.status === 404) {
      return {
        topics: [],
        pagination: { page: 1, limit: 10, total_count: 0, total_pages: 0 },
      };
    }
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.error || `Failed to fetch topics (${res.status})`);
  }

  const json = await res.json();
  return {
    topics: json.data?.topics ?? [],
    pagination: json.data?.pagination ?? {
      page: 1,
      limit: 10,
      total_count: 0,
      total_pages: 0,
    },
  };
}

async function authedFetch(url: string, init: RequestInit, accessToken: string | null) {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      ...init.headers,
    },
  });
  if (!res.ok && res.status !== 204) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || errorData.error || `Request failed (${res.status})`);
  }
  if (res.status === 204) return { success: true };
  return res.json();
}

/** Maps over every loaded page's `topics` array, leaving pagination untouched. */
function mapTopicsInPages(
  data: InfiniteData<TopicsPage> | undefined,
  fn: (t: Topic) => Topic,
): InfiniteData<TopicsPage> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      topics: page.topics.map(fn),
    })),
  };
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useTopicsInfinite(
  options: UseTopicsInfiniteOptions,
): UseTopicsInfiniteReturn {
  const {
    podcastId,
    source,
    type,
    speakerXHandle,
    speakerProfileId,
    sort = "most_upvoted",
    trendingDays = 7,
    limit = 10,
    enabled = true,
    staleTime = DEFAULT_STALE_TIME_MS,
    refetchOnWindowFocus = true,
  } = options;

  const queryClient = useQueryClient();
  const { userSignedIn, userInfo } = useAuthState();
  const { accessToken, isLoading: tokenLoading } = useAccessToken();

  // Wait for the access-token to resolve before fetching so we get has_voted
  // in a single request (avoids a double fetch: once without, once with token).
  const authReady = !userSignedIn || !!accessToken;
  const queryEnabled = enabled && !!podcastId && authReady && !tokenLoading;

  // Build the base URL (without page — that's added by queryFn via pageParam)
  const baseParams = useMemo(() => {
    const p = new URLSearchParams();
    p.append("podcast_id", podcastId);
    if (source) p.append("source", source);
    if (type) p.append("type", type);
    // Profile id wins; the handle is only a fallback for callers that have no id.
    // The handle MUST be validated, not just truthy: callers pass a nominee's URL
    // key, which is a SLUG for an X-less nominee, and TopicsQuerySchema refines on
    // isValidTwitterHandle (hyphens and >15 chars fail) — sending one 400s the whole
    // request. Sending neither would be worse still: no speaker param means
    // get_topics_with_stats returns the ENTIRE podcast's topics rendered as one
    // guest's, so the caller must supply a profile id when it has no valid handle.
    if (speakerProfileId) {
      p.append("speaker_profile_id", speakerProfileId);
    } else if (speakerXHandle && isValidTwitterHandle(formatTwitterHandle(speakerXHandle))) {
      p.append("speaker_x_handle", formatTwitterHandle(speakerXHandle) as string);
    }
    p.append("sort", sort);
    p.append("trending_days", trendingDays.toString());
    p.append("limit", limit.toString());
    return p.toString();
  }, [podcastId, source, type, speakerXHandle, speakerProfileId, sort, trendingDays, limit]);

  const queryKey = topicsKeys.list(podcastId, {
    source,
    type,
    speakerXHandle,
    speakerProfileId,
    sort,
    accessToken,
  });

  const query = useInfiniteQuery<TopicsPage>({
    // Each filter+sort+source+auth combination is its own cache entry.
    queryKey,
    queryFn: ({ pageParam }) => {
      const url = `/api/v2/topics?${baseParams}&page=${pageParam}`;
      return fetchTopicsPage(url, accessToken);
    },
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.page < lastPage.pagination.total_pages
        ? lastPage.pagination.page + 1
        : undefined,
    enabled: queryEnabled,
    staleTime,
    refetchOnWindowFocus,
    retry: 2,
  });

  // Flatten all pages into a single array
  const topics = useMemo(
    () => query.data?.pages.flatMap((p) => p.topics) ?? [],
    [query.data],
  );

  const lastPage = query.data?.pages?.at(-1);
  const totalCount = lastPage?.pagination.total_count ?? 0;

  // ─── Mutations ──────────────────────────────────────────────────────────
  // Optimistic-first: apply the change to the cache immediately, roll back
  // onError, reconcile onSettled via invalidateQueries — the pattern the old CLAUDE.md
  // mandated for all new TanStack writes.

  /**
   * A single topic can live in several cache entries at once: the merged
   * "All" list (no `type`) and whichever per-type ("Topics"/"Questions") list
   * it belongs to, for THIS SAME podcast + speaker scope. `queryClient.
   * invalidateQueries({ queryKey })` above only marked THIS hook instance's
   * own exact entry stale — a vote cast from the "All" tab left an already-
   * mounted "Topics"/"Questions" tab showing the pre-vote count until its own
   * staleTime/focus revalidation caught up (and vice versa). This predicate
   * invalidates every `topicsKeys.list(...)` entry sharing this call's
   * podcastId + speakerXHandle + speakerProfileId, regardless of `source`/
   * `type`/`sort`/`accessToken` — so a mutation from any tab refreshes every
   * other mounted tab. `topicsKeys.hero` (key[2] === "hero", never a `list`
   * key's `source`) is deliberately excluded: it's a distinct, differently-
   * sorted/filtered preview the hero renders from its own query, not a sibling
   * view of this same list.
   */
  const invalidateTopicListSiblings = () => {
    queryClient.invalidateQueries({
      predicate: (q) => {
        const key = q.queryKey;
        return (
          Array.isArray(key) &&
          key[0] === "topics" &&
          key[1] === podcastId &&
          key[2] !== "hero" &&
          // topicsKeys.list() normalizes an omitted speakerXHandle/speakerProfileId
          // to `null` (not `undefined` — Next.js's getServerSideProps refuses to
          // serialize `undefined` anywhere in the dehydrated query keys it seeds),
          // so this call's own possibly-`undefined` params must be normalized the
          // same way before comparing against the key.
          key[4] === (speakerXHandle ?? null) &&
          key[5] === (speakerProfileId ?? null)
        );
      },
    });
  };

  const voteMutation = useMutation({
    mutationFn: async ({ topicId, remove }: { topicId: string; remove: boolean }) => {
      const token = await getFEAccessToken();
      return authedFetch(`/api/v2/topics/${topicId}/votes`, { method: remove ? "DELETE" : "POST" }, token);
    },
    onMutate: async ({ topicId, remove }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<InfiniteData<TopicsPage>>(queryKey);
      queryClient.setQueryData<InfiniteData<TopicsPage>>(
        queryKey,
        (current) =>
          mapTopicsInPages(current, (t) =>
            t.id === topicId
              ? {
                  ...t,
                  has_voted: !remove,
                  votes_count: remove ? Math.max(0, (t.votes_count || 0) - 1) : (t.votes_count || 0) + 1,
                }
              : t,
          ),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      const message = (err as Error).message;
      if (!(message.includes("already voted") || message.includes("409"))) {
        toast.error(message || "Failed to update vote");
      }
    },
    onSettled: () => {
      invalidateTopicListSiblings();
    },
  });

  const editMutation = useMutation({
    mutationFn: async ({
      topicId,
      data,
    }: {
      topicId: string;
      data: { title: string; description?: string | null };
    }) => {
      const token = await getFEAccessToken();
      return authedFetch(`/api/v2/topics/${topicId}`, { method: "PUT", body: JSON.stringify(data) }, token);
    },
    onSuccess: () => {
      invalidateTopicListSiblings();
    },
    onError: (err) => {
      toast.error((err as Error).message || "Failed to update topic");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (topicId: string) => {
      const token = await getFEAccessToken();
      return authedFetch(`/api/v2/topics/${topicId}`, { method: "DELETE" }, token);
    },
    onMutate: async (topicId) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<InfiniteData<TopicsPage>>(queryKey);
      queryClient.setQueryData<InfiniteData<TopicsPage>>(queryKey, (current) => {
        if (!current) return current;
        return {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            topics: page.topics.filter((t) => t.id !== topicId),
          })),
        };
      });
      return { previous };
    },
    onError: (err, _topicId, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error((err as Error).message || "Failed to delete topic");
    },
    onSettled: () => {
      invalidateTopicListSiblings();
    },
  });

  const featureMutation = useMutation({
    mutationFn: async ({ topicId }: { topicId: string; nextFeatured: boolean }) => {
      const token = await getFEAccessToken();
      return authedFetch(`/api/v2/topics/${topicId}/feature`, { method: "POST" }, token);
    },
    onMutate: async ({ topicId, nextFeatured }) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<InfiniteData<TopicsPage>>(queryKey);
      queryClient.setQueryData<InfiniteData<TopicsPage>>(
        queryKey,
        (current) => mapTopicsInPages(current, (t) => (t.id === topicId ? { ...t, is_featured: nextFeatured } : t)),
      );
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error((err as Error).message || "Failed to update feature state");
    },
    onSettled: () => {
      invalidateTopicListSiblings();
    },
  });

  const requireAuth = (message: string): boolean => {
    if (!userSignedIn || !userInfo?.id) {
      toast.error(message);
      return false;
    }
    return true;
  };

  const upvoteTopic = async (topicId: string): Promise<boolean> => {
    if (!requireAuth("Please log in to upvote.")) return false;
    try {
      await voteMutation.mutateAsync({ topicId, remove: false });
      return true;
    } catch (err) {
      // "already voted" / 409 is treated as success (matches the old useTopics
      // behavior) — anything else is a real failure (toast already shown by
      // voteMutation's onError).
      const message = (err as Error).message || "";
      return message.includes("already voted") || message.includes("409");
    }
  };

  const removeVote = async (topicId: string): Promise<boolean> => {
    if (!requireAuth("Please log in to vote.")) return false;
    try {
      await voteMutation.mutateAsync({ topicId, remove: true });
      return true;
    } catch {
      return false;
    }
  };

  const editTopic = async (
    topicId: string,
    data: { title: string; description?: string | null },
  ): Promise<Topic | null> => {
    if (!requireAuth("Please log in to edit topics.")) return null;
    try {
      const response = await editMutation.mutateAsync({ topicId, data });
      if (response?.data?.topic) {
        toast.success("Topic updated successfully");
        return response.data.topic as Topic;
      }
      return null;
    } catch {
      return null;
    }
  };

  const deleteTopic = async (topicId: string): Promise<boolean> => {
    if (!requireAuth("Please log in to delete topics.")) return false;
    try {
      await deleteMutation.mutateAsync(topicId);
      toast.success("Topic deleted successfully");
      return true;
    } catch {
      return false;
    }
  };

  const toggleFeature = async (topicId: string, nextFeatured: boolean): Promise<boolean> => {
    try {
      await featureMutation.mutateAsync({ topicId, nextFeatured });
      toast.success(nextFeatured ? "Featured" : "Unfeatured");
      return true;
    } catch {
      return false;
    }
  };

  return {
    topics,
    totalCount,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage ?? false,
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
    upvoteTopic,
    removeVote,
    editTopic,
    deleteTopic,
    toggleFeature,
    isVoting: voteMutation.isPending,
    isEditing: editMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
