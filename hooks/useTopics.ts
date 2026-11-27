// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { useMemo, useCallback, useState, useEffect } from "react";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";
import { Topic, TopicVote, TopicComment } from "@/interfaces/podcast";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

// SWR fetcher function with optional auth header
const fetcher = async ([url, accessToken]: [string, string | null]) => {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` }),
    },
  });
  if (!response.ok) {
    if (response.status === 404) {
      return { success: true, data: { topics: [], pagination: { page: 1, limit: 50, total_count: 0, total_pages: 0 } } };
    }
    const errorData = await response.json();
    throw new Error(errorData.message || errorData.error || "Failed to fetch");
  }
  return await response.json();
};

// Fetcher for comments
const commentsFetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status === 404) {
      return { success: true, data: { comments: [], pagination: { page: 1, limit: 50, total_count: 0, total_pages: 0 } } };
    }
    const errorData = await response.json();
    throw new Error(errorData.message || errorData.error || "Failed to fetch comments");
  }
  return await response.json();
};

// Generic mutation function
const mutationFn = async (
  url: string, 
  { arg }: { arg: { method: "POST" | "PUT" | "DELETE"; accessToken: string; body?: any } }
) => {
  const { method, accessToken, body } = arg;
  
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
    },
    ...(body && { body: JSON.stringify(body) })
  });

  if (!response.ok) {
    if (response.status === 204) {
      return { success: true };
    }
    const text = await response.text();
    let errorMessage: string;
    try {
      const errorData = JSON.parse(text);
      errorMessage = errorData.message || errorData.error || `Failed to ${method.toLowerCase()}`;
    } catch {
      errorMessage = `Server error (${response.status})`;
    }
    throw new Error(errorMessage);
  }

  if (response.status === 204) {
    return { success: true };
  }

  return await response.json();
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type TopicSortOption = "most_upvoted" | "trending" | "most_recent";

interface UseTopicsOptions {
  nominationId?: string;
  podcastId?: string;
  speakerXHandle?: string;
  /** Canonical speaker identity. Preferred over `speakerXHandle` — and the only
   *  one that works for an X-less speaker, whose speaker_x_handle is NULL. */
  speakerProfileId?: string;
  type?: "statement" | "question";
  source?: "ai" | "user";
  sort?: TopicSortOption;
  trendingDays?: number;
  page?: number;
  limit?: number;
  enabled?: boolean;
  /** Set false when the caller manages its own accumulation and wants a clean
   *  loading state on key changes. Defaults to true. */
  keepPreviousData?: boolean;
  /**
   * SSR-hydrated topics (e.g. from the podcast page bundle) to seed as SWR
   * `fallbackData` for THIS call's `type` — split by `type` before being
   * passed in, mirroring `useEmbeddedMedia`'s fallbackData pattern. Only a
   * non-empty subset counts as real SSR data (an empty array would otherwise
   * suppress the mount fetch and hide rows that exist). Best-effort first
   * paint only — the bundle sorts topics by votes, not by whatever `sort`
   * the caller/user has selected, so a fetch on mount still reconciles.
   */
  initialTopics?: Topic[];
  /** Revalidate on window focus. Defaults to false (existing behavior) — set
   *  true for a call seeded with `initialTopics` so a stale SSR/first-paint
   *  snapshot gets refreshed when the user comes back to the tab. */
  revalidateOnFocus?: boolean;
  /** SWR dedupingInterval override. Defaults to 30_000. */
  dedupingInterval?: number;
}

interface UseTopicsReturn {
  topics: Topic[];
  isLoading: boolean;
  error: Error | null;
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
  mutate: () => void;
  // Topic mutations
  createTopic: (data: {
    type?: "statement" | "question";
    title: string;
    description?: string;
    nominationId?: string;
    podcastId?: string;
    speakerXHandle?: string;
    /** Canonical speaker identity; the only one an X-less speaker has. */
    speakerProfileId?: string;
  }) => Promise<Topic | null>;
  isCreating: boolean;
  // Edit/Delete mutations
  editTopic: (topicId: string, data: { title: string; description?: string | null }) => Promise<Topic | null>;
  deleteTopic: (topicId: string) => Promise<boolean>;
  isEditing: boolean;
  isDeleting: boolean;
  // Vote mutations
  upvoteTopic: (topicId: string) => Promise<boolean>;
  removeVote: (topicId: string) => Promise<boolean>;
  isVoting: boolean;
}

/**
 * Hook for fetching and managing topics (statements and questions)
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useTopics = (options: UseTopicsOptions = {}): UseTopicsReturn => {
  const {
    nominationId,
    podcastId,
    speakerXHandle,
    speakerProfileId,
    type,
    source,
    sort = "most_upvoted",
    trendingDays = 7,
    page = 1,
    limit = 50,
    enabled = true,
    keepPreviousData = true,
    initialTopics,
    revalidateOnFocus = false,
    dedupingInterval = 30000,
  } = options;

  const { userSignedIn, userInfo } = useAuthState();

  // Get access token for authenticated requests (to get has_voted status)
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    if (userSignedIn) {
      getFEAccessToken().then(setAccessToken).catch(() => setAccessToken(null));
    } else {
      setAccessToken(null);
    }
  }, [userSignedIn]);

  // Build the URL (not the full SWR key)
  const topicsUrl = useMemo(() => {
    if (!enabled) return null;
    
    const params = new URLSearchParams();
    if (nominationId) params.append("nomination_id", nominationId);
    if (podcastId) params.append("podcast_id", podcastId);
    // Profile id is the canonical filter; the handle stays supported for legacy
    // callers. Sending both is harmless — the RPC ANDs them and they agree.
    if (speakerProfileId) params.append("speaker_profile_id", speakerProfileId);
    if (speakerXHandle) {
      const formattedHandle = formatTwitterHandle(speakerXHandle);
      // MUST validate, not just format: callers pass the nominee's URL key, which
      // for an X-less nominee is a SLUG. formatTwitterHandle blindly prefixes '@',
      // producing "@some-slug-a1b2c3" — which fails TopicsQuerySchema's
      // isValidTwitterHandle refine and makes the whole request 400, dropping the
      // topics we would otherwise have matched via speaker_profile_id.
      if (formattedHandle && isValidTwitterHandle(formattedHandle)) {
        params.append("speaker_x_handle", formattedHandle);
      }
    }
    if (type) params.append("type", type);
    if (source) params.append("source", source);
    params.append("sort", sort);
    params.append("trending_days", trendingDays.toString());
    params.append("page", page.toString());
    params.append("limit", limit.toString());
    
    return `/api/v2/topics?${params.toString()}`;
  }, [enabled, nominationId, podcastId, speakerXHandle, speakerProfileId, type, source, sort, trendingDays, page, limit]);

  // Build SWR key as array [url, accessToken] - changes when auth state changes to refetch has_voted
  // For signed-in users, wait for accessToken to resolve before fetching to avoid double-fetch
  // (first with null token, then again with real token)
  const topicsKey = useMemo(() => {
    if (!topicsUrl) return null;
    if (userSignedIn && !accessToken) return null;
    return [topicsUrl, accessToken] as [string, string | null];
  }, [topicsUrl, accessToken, userSignedIn]);

  // Only a non-empty initialTopics list counts as real SSR data — an empty
  // array would suppress the mount fetch (fallbackData present) and hide rows
  // that exist but weren't in the bundle's top slice. Mirrors useEmbeddedMedia.
  const hasFallback = Array.isArray(initialTopics) && initialTopics.length > 0;
  const fallbackData = hasFallback
    ? {
        success: true,
        data: {
          topics: initialTopics,
          pagination: { page: 1, limit: initialTopics!.length, total_count: initialTopics!.length, total_pages: 1 },
        },
      }
    : undefined;

  const { data, error, isValidating, mutate } = useSWR(
    topicsKey,
    fetcher,
    {
      revalidateOnFocus,
      revalidateOnReconnect: false,
      dedupingInterval,
      errorRetryCount: 2,
      errorRetryInterval: 2000,
      keepPreviousData, // Callers that manage their own accumulation should pass false
      fallbackData,
    }
  );

  // Create topic mutation
  const { trigger: triggerCreate, isMutating: isCreating } = useSWRMutation(
    "/api/v2/topics",
    mutationFn
  );

  // Vote mutation - we'll use a dynamic key
  const { trigger: triggerVote, isMutating: isVoting } = useSWRMutation(
    topicsKey ? "topic-vote-action" : null,
    async (_key: string, { arg }: { arg: { topicId: string; method: "POST" | "DELETE"; accessToken: string } }) => {
      const { topicId, method, accessToken } = arg;
      const url = `/api/v2/topics/${topicId}/votes`;

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
        }
      });

      if (!response.ok) {
        if (response.status === 204) {
          return { success: true };
        }
        const errorData = await response.json();
        throw new Error(errorData.message || errorData.error || "Failed to update vote");
      }

      if (response.status === 204) {
        return { success: true };
      }

      return await response.json();
    }
  );

  // Edit topic mutation
  const { trigger: triggerEdit, isMutating: isEditing } = useSWRMutation(
    topicsKey ? "topic-edit-action" : null,
    async (_key: string, { arg }: { arg: { topicId: string; accessToken: string; body: { title: string; description?: string | null } } }) => {
      const { topicId, accessToken, body } = arg;
      const url = `/api/v2/topics/${topicId}`;

      const response = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
        },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || errorData.error || "Failed to update topic");
      }

      return await response.json();
    }
  );

  // Delete topic mutation
  const { trigger: triggerDelete, isMutating: isDeleting } = useSWRMutation(
    topicsKey ? "topic-delete-action" : null,
    async (_key: string, { arg }: { arg: { topicId: string; accessToken: string } }) => {
      const { topicId, accessToken } = arg;
      const url = `/api/v2/topics/${topicId}`;

      const response = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
        }
      });

      if (!response.ok) {
        if (response.status === 204) {
          return { success: true };
        }
        const errorData = await response.json();
        throw new Error(errorData.message || errorData.error || "Failed to delete topic");
      }

      if (response.status === 204) {
        return { success: true };
      }

      return await response.json();
    }
  );

  const topics = useMemo(() => {
    return data?.data?.topics || [];
  }, [data]);

  const pagination = useMemo(() => {
    return data?.data?.pagination || { page: 1, limit: 50, total_count: 0, total_pages: 0 };
  }, [data]);

  // Only show loading on initial load when there's no data at all
  // With keepPreviousData, we'll have stale data during revalidation, so don't show loading spinner
  const isLoading = !data && !error && isValidating;

  /**
   * Create a new topic
   */
  const createTopic = useCallback(async (topicData: {
    type?: "statement" | "question";
    title: string;
    description?: string;
    nominationId?: string;
    podcastId?: string;
    speakerXHandle?: string;
    /** Canonical speaker identity; the only one an X-less speaker has. */
    speakerProfileId?: string;
  }): Promise<Topic | null> => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to create a topic.",
        variant: "destructive"
      });
      return null;
    }

    try {
      const accessToken = await getFEAccessToken();
      // Format speaker_x_handle to ensure it starts with @ for validation, then
      // VALIDATE it: callers pass the nominee's URL key, which is a SLUG for an
      // X-less speaker. Sending "@some-slug-a1b2c3" fails CreateTopicSchema's
      // isValidTwitterHandle refine and 400s the submission, so drop it and rely
      // on speaker_profile_id instead.
      const formatted = formatTwitterHandle(topicData.speakerXHandle);
      const formattedSpeakerXHandle = formatted && isValidTwitterHandle(formatted) ? formatted : null;

      // FAIL CLOSED. If the caller handed us a non-empty speaker reference that is
      // NOT a usable handle (i.e. a profile slug) and no profile id, we have no way
      // to attribute the topic. Posting anyway sends both identities as null, and
      // tg_sync_topic_speaker_profile then treats it as a PODCAST-LEVEL topic — the
      // submission is silently saved un-attributed and shows up on the podcast page
      // and on other guests' pages. Refuse instead of corrupting attribution.
      const speakerRefSupplied = !!topicData.speakerXHandle?.trim();
      if (speakerRefSupplied && !formattedSpeakerXHandle && !topicData.speakerProfileId) {
        console.error(
          "[useTopics] refusing to create a topic: speaker reference is not a valid handle and no speakerProfileId was supplied",
          { speakerXHandle: topicData.speakerXHandle },
        );
        toast({
          title: "Couldn't add that",
          description: "We couldn't attribute this to the guest. Please refresh and try again.",
          variant: "destructive",
        });
        return null;
      }

      const response = await triggerCreate({
        method: "POST",
        accessToken,
        body: {
          ...(topicData.type && { type: topicData.type }),
          title: topicData.title,
          description: topicData.description || null,
          nomination_id: topicData.nominationId || null,
          podcast_id: topicData.podcastId || null,
          // ONE identity, never both. tg_sync_topic_speaker_profile RAISEs when the
          // pair disagrees, and callers pass a handle from a cached row
          // (nomination_signatures.x_handle) that nothing re-syncs when a profile's
          // handle changes — so a renamed guest would make real submissions 500.
          // Mirrors topicSpeakerIdentity() on the server. The trigger derives the
          // other column either way.
          ...(topicData.speakerProfileId
            ? { speaker_profile_id: topicData.speakerProfileId }
            : { speaker_x_handle: formattedSpeakerXHandle }),
        }
      });

      if (response?.data?.topic) {
        // Revalidate topics list
        mutate();
        return response.data.topic;
      }

      return null;
    } catch (error) {
      console.error("Error creating topic:", error);
      toast({
        title: "Error",
        description: (error as Error).message || "Failed to create topic",
        variant: "destructive"
      });
      return null;
    }
  }, [userSignedIn, userInfo?.id, triggerCreate, mutate]);

  /**
   * Upvote a topic
   */
  const upvoteTopic = useCallback(async (topicId: string): Promise<boolean> => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to upvote.",
        variant: "destructive"
      });
      return false;
    }

    // Optimistic update — instantly reflect in UI
    mutate(
      (current: any) => {
        if (!current?.data?.topics) return current;
        return {
          ...current,
          data: {
            ...current.data,
            topics: current.data.topics.map((t: any) =>
              t.id === topicId
                ? { ...t, has_voted: true, votes_count: (t.votes_count || 0) + 1 }
                : t
            ),
          },
        };
      },
      { revalidate: false }
    );

    try {
      const accessToken = await getFEAccessToken();
      await triggerVote({
        topicId,
        method: "POST",
        accessToken
      });

      // Revalidate to get server truth
      mutate();
      return true;
    } catch (error) {
      console.error("Error upvoting topic:", error);

      const errorMessage = (error as Error).message;
      if (errorMessage.includes("already voted") || errorMessage.includes("409")) {
        return true;
      }

      // Rollback optimistic update
      mutate();
      toast({
        title: "Error",
        description: errorMessage || "Failed to upvote",
        variant: "destructive"
      });
      return false;
    }
  }, [userSignedIn, userInfo?.id, triggerVote, mutate]);

  /**
   * Remove vote from a topic
   */
  const removeVote = useCallback(async (topicId: string): Promise<boolean> => {
    if (!userSignedIn || !userInfo?.id) {
      return false;
    }

    // Optimistic update
    mutate(
      (current: any) => {
        if (!current?.data?.topics) return current;
        return {
          ...current,
          data: {
            ...current.data,
            topics: current.data.topics.map((t: any) =>
              t.id === topicId
                ? { ...t, has_voted: false, votes_count: Math.max(0, (t.votes_count || 0) - 1) }
                : t
            ),
          },
        };
      },
      { revalidate: false }
    );

    try {
      const accessToken = await getFEAccessToken();
      await triggerVote({
        topicId,
        method: "DELETE",
        accessToken
      });

      mutate();
      return true;
    } catch (error) {
      console.error("Error removing vote:", error);
      mutate();
      toast({
        title: "Error",
        description: (error as Error).message || "Failed to remove vote",
        variant: "destructive"
      });
      return false;
    }
  }, [userSignedIn, userInfo?.id, triggerVote, mutate]);

  /**
   * Edit an existing topic (only the creator can edit)
   */
  const editTopic = useCallback(async (
    topicId: string,
    data: { title: string; description?: string | null }
  ): Promise<Topic | null> => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to edit topics.",
        variant: "destructive"
      });
      return null;
    }

    try {
      const accessToken = await getFEAccessToken();
      const response = await triggerEdit({
        topicId,
        accessToken,
        body: data
      });

      if (response?.data?.topic) {
        // Revalidate topics list
        mutate();
        toast({
          title: "Success",
          description: "Topic updated successfully",
        });
        return response.data.topic;
      }

      return null;
    } catch (error) {
      console.error("Error editing topic:", error);
      toast({
        title: "Error",
        description: (error as Error).message || "Failed to update topic",
        variant: "destructive"
      });
      return null;
    }
  }, [userSignedIn, userInfo?.id, triggerEdit, mutate]);

  /**
   * Delete a topic (only the creator can delete)
   */
  const deleteTopic = useCallback(async (topicId: string): Promise<boolean> => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to delete topics.",
        variant: "destructive"
      });
      return false;
    }

    try {
      const accessToken = await getFEAccessToken();
      await triggerDelete({
        topicId,
        accessToken
      });

      // Revalidate topics list
      mutate();
      toast({
        title: "Success",
        description: "Topic deleted successfully",
      });
      return true;
    } catch (error) {
      console.error("Error deleting topic:", error);
      toast({
        title: "Error",
        description: (error as Error).message || "Failed to delete topic",
        variant: "destructive"
      });
      return false;
    }
  }, [userSignedIn, userInfo?.id, triggerDelete, mutate]);

  return {
    topics,
    isLoading,
    error: error || null,
    pagination,
    mutate,
    createTopic,
    isCreating,
    editTopic,
    deleteTopic,
    isEditing,
    isDeleting,
    upvoteTopic,
    removeVote,
    isVoting,
  };
};

// ============================================================================
// useTopicComments - Hook for fetching and managing comments on a topic
// ============================================================================

interface UseTopicCommentsOptions {
  topicId: string;
  page?: number;
  limit?: number;
  enabled?: boolean;
}

interface UseTopicCommentsReturn {
  comments: TopicComment[];
  isLoading: boolean;
  error: Error | null;
  pagination: {
    page: number;
    limit: number;
    total_count: number;
    total_pages: number;
  };
  mutate: () => void;
  createComment: (content: string, parentId?: string) => Promise<TopicComment | null>;
  isCreating: boolean;
}

/**
 * Hook for fetching and managing comments on a topic
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useTopicComments = (options: UseTopicCommentsOptions): UseTopicCommentsReturn => {
  const { topicId, page = 1, limit = 50, enabled = true } = options;

  const { userSignedIn, userInfo } = useAuthState();

  const commentsKey = useMemo(() => {
    if (!enabled || !topicId) return null;
    
    const params = new URLSearchParams();
    params.append("page", page.toString());
    params.append("limit", limit.toString());
    
    return `/api/v2/topics/${topicId}/comments?${params.toString()}`;
  }, [enabled, topicId, page, limit]);

  const { data, error, isValidating, mutate } = useSWR(
    commentsKey,
    commentsFetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 30000,
      errorRetryCount: 2,
      keepPreviousData: true, // Keep showing previous data while fetching new data
    }
  );

  const { trigger: triggerCreateComment, isMutating: isCreating } = useSWRMutation(
    topicId ? `/api/v2/topics/${topicId}/comments` : null,
    mutationFn
  );

  const comments = useMemo(() => {
    return data?.data?.comments || [];
  }, [data]);

  const pagination = useMemo(() => {
    return data?.data?.pagination || { page: 1, limit: 50, total_count: 0, total_pages: 0 };
  }, [data]);

  // Only show loading on initial load when there's no data at all
  const isLoading = !data && !error && isValidating;

  /**
   * Create a new comment or reply
   */
  const createComment = useCallback(async (content: string, parentId?: string): Promise<TopicComment | null> => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to comment.",
        variant: "destructive"
      });
      return null;
    }

    if (!topicId) {
      toast({
        title: "Error",
        description: "Topic ID is required.",
        variant: "destructive"
      });
      return null;
    }

    try {
      const accessToken = await getFEAccessToken();
      const response = await triggerCreateComment({
        method: "POST",
        accessToken,
        body: {
          content,
          parent_id: parentId || null,
        }
      });

      if (response?.data?.comment) {
        // Revalidate comments
        mutate();
        return response.data.comment;
      }

      return null;
    } catch (error) {
      console.error("Error creating comment:", error);
      toast({
        title: "Error",
        description: (error as Error).message || "Failed to create comment",
        variant: "destructive"
      });
      return null;
    }
  }, [userSignedIn, userInfo?.id, topicId, triggerCreateComment, mutate]);

  return {
    comments,
    isLoading,
    error: error || null,
    pagination,
    mutate,
    createComment,
    isCreating,
  };
};

