// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface NominationUpdate {
  id: string;
  podcast_id: string;
  x_handle: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
  created_by: {
    id: string;
    display_name: string | null;
  } | null;
}

interface UpdatesResponse {
  success: boolean;
  data: {
    updates: NominationUpdate[];
    total: number;
  };
}

const fetcher = async (url: string): Promise<UpdatesResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch updates");
  }
  return res.json();
};

/**
 * @param nomineeIdentifier a profile SLUG (canonical, and the only option for an
 *   X-less nominee) or a legacy x_handle. The endpoint resolves either.
 *
 * Previously this took an x_handle. For an X-less nominee the caller passed the
 * guest page's `formattedXHandle`, which is slug-first — so the request DID fire
 * (the value was truthy) but the handle-keyed endpoint matched zero rows, and the
 * section rendered its empty state while the data sat in the database.
 */
/**
 * `ssrFallback` seeds SWR so this section renders from the SSR HTML instead of
 * appearing after a post-hydration round trip. It comes off the nomination
 * page's `get_nomination_page_sections` bundle, which already fetched this list
 * server-side — same wiring `useNominationSponsors` uses.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationUpdates(
  podcastId: string | undefined,
  nomineeIdentifier: string | undefined,
  ssrFallback?: NominationUpdate[]
) {
  const apiUrl =
    podcastId && nomineeIdentifier
      ? `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/updates`
      : null;

  const { data, error, isLoading, mutate } = useSWR<UpdatesResponse>(apiUrl, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
    fallbackData: ssrFallback
      ? { success: true, data: { updates: ssrFallback, total: ssrFallback.length } }
      : undefined,
  });

  const createUpdate = async (updateData: {
    title: string;
    content: string;
    is_pinned?: boolean;
  }): Promise<NominationUpdate> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();
    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/updates`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify(updateData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to create update");
    }

    const result = await res.json();
    mutate();
    return result.data.update;
  };

  const editUpdate = async (updateData: {
    id: string;
    title?: string;
    content?: string;
    is_pinned?: boolean;
  }): Promise<NominationUpdate> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();
    // Transform id to update_id for API compatibility
    const { id, ...rest } = updateData;
    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/updates`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ update_id: id, ...rest }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to update");
    }

    const result = await res.json();
    mutate();
    return result.data.update;
  };

  const deleteUpdate = async (id: string): Promise<void> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();
    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/updates`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ update_id: id }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to delete update");
    }

    mutate();
  };

  const togglePin = async (id: string): Promise<void> => {
    const update = (data?.data?.updates || []).find((u) => u.id === id);
    if (!update) {
      throw new Error("Update not found");
    }

    await editUpdate({
      id,
      is_pinned: !update.is_pinned,
    });
  };

  return {
    updates: data?.data?.updates || [],
    total: data?.data?.total || 0,
    isLoading,
    error,
    mutate,
    createUpdate,
    editUpdate,
    deleteUpdate,
    togglePin,
  };
}
