// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type {
  CampaignWithCounts,
  CampaignSignature,
  CampaignVideo,
  CampaignActivity,
  CampaignAppearance,
} from "@/interfaces/campaign";

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch");
  }
  const data = await response.json();
  if (!data.success) {
    throw new Error(data.message || data.error || "API error");
  }
  return data.data;
};

/**
 * Hook for fetching campaign data with counts
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaign(slug: string | undefined) {
  const { data, error, isLoading, mutate } = useSWR<{ campaign: CampaignWithCounts }>(
    slug ? `/api/v2/campaigns/${slug}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      dedupingInterval: 5000,
      keepPreviousData: true, // Prevent loading state flash on remount
    }
  );

  return {
    campaign: data?.campaign,
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
}

/**
 * Hook for fetching campaign signatures with pagination
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaignSignatures(
  slug: string | undefined,
  options?: {
    page?: number;
    limit?: number;
    publicOnly?: boolean;
    withComment?: boolean;
    featuredOnly?: boolean;
  }
) {
  const { page = 1, limit = 20, publicOnly = true, withComment = false, featuredOnly = false } = options || {};

  const queryParams = new URLSearchParams({
    page: page.toString(),
    limit: limit.toString(),
    public_only: publicOnly.toString(),
    with_comment: withComment.toString(),
    featured_only: featuredOnly.toString(),
  });

  const { data, error, isLoading, mutate } = useSWR<{
    signatures: CampaignSignature[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      hasMore: boolean;
    };
  }>(
    slug ? `/api/v2/campaigns/${slug}/signatures?${queryParams}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 5000,
      keepPreviousData: true, // Prevent loading state flash on remount
    }
  );

  return {
    signatures: data?.signatures || [],
    pagination: data?.pagination,
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
}

/**
 * Hook for fetching campaign videos with pagination
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaignVideos(
  slug: string | undefined,
  options?: {
    page?: number;
    limit?: number;
    featuredOnly?: boolean;
  }
) {
  const { page = 1, limit = 12, featuredOnly = false } = options || {};

  const queryParams = new URLSearchParams({
    page: page.toString(),
    limit: limit.toString(),
    featured_only: featuredOnly.toString(),
  });

  const { data, error, isLoading, mutate } = useSWR<{
    videos: CampaignVideo[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      hasMore: boolean;
    };
  }>(
    slug ? `/api/v2/campaigns/${slug}/videos?${queryParams}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 10000,
      keepPreviousData: true, // Prevent loading state flash on remount
    }
  );

  return {
    videos: data?.videos || [],
    pagination: data?.pagination,
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
}

/**
 * Hook for fetching unified campaign activity (signatures, comments, videos, votes)
 * Used by CampaignActivityCarousel for the unified activity feed
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaignActivity(
  slug: string | undefined,
  options?: {
    limit?: number;
  }
) {
  const { limit = 30 } = options || {};

  const { data, error, isLoading, mutate } = useSWR<{
    activities: CampaignActivity[];
  }>(
    slug ? `/api/v2/campaigns/${slug}/activity?limit=${limit}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 10000, // Cache for 10 seconds
      keepPreviousData: true,
    }
  );

  return {
    activities: data?.activities || [],
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
}

/**
 * Hook for fetching campaign appearances (podcast episodes discussing the campaign topic)
 * Used by CampaignAppearancesCarousel to show recent appearances
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaignAppearances(
  slug: string | undefined,
  options?: {
    limit?: number;
  }
) {
  const { limit = 20 } = options || {};

  const { data, error, isLoading, mutate } = useSWR<{
    appearances: CampaignAppearance[];
  }>(
    slug ? `/api/v2/campaigns/${slug}/appearances?limit=${limit}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 10000,
      keepPreviousData: true,
    }
  );

  return {
    appearances: data?.appearances || [],
    isLoading,
    isError: !!error,
    error,
    mutate,
  };
}

/**
 * Extended signature data stored in localStorage (includes campaign metadata)
 */
interface StoredCampaignSignature extends CampaignSignature {
  campaign_title?: string;
  signature_count?: number;
}

/**
 * Hook for checking if current user has signed the campaign (by email in localStorage)
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCampaignSignatureCheck(campaignSlug: string | undefined) {
  // Check localStorage for signature
  const getStoredSignature = (): StoredCampaignSignature | null => {
    if (typeof window === "undefined") return null;
    try {
      const stored = localStorage.getItem(`campaign_signature_${campaignSlug}`);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // Ignore parse errors
    }
    return null;
  };

  const storeSignature = (
    signature: CampaignSignature,
    campaignTitle?: string,
    signatureCount?: number
  ) => {
    if (typeof window === "undefined") return;
    try {
      const dataToStore: StoredCampaignSignature = {
        ...signature,
        campaign_title: campaignTitle,
        signature_count: signatureCount,
      };
      localStorage.setItem(
        `campaign_signature_${campaignSlug}`,
        JSON.stringify(dataToStore)
      );

      // Dispatch custom event for sidebar to update
      window.dispatchEvent(new CustomEvent("campaignSigned"));
    } catch {
      // Ignore storage errors
    }
  };

  const clearStoredSignature = () => {
    if (typeof window === "undefined") return;
    try {
      localStorage.removeItem(`campaign_signature_${campaignSlug}`);
    } catch {
      // Ignore storage errors
    }
  };

  return {
    storedSignature: getStoredSignature(),
    storeSignature,
    clearStoredSignature,
  };
}
