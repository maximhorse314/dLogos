// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type { NominationCatalyst, SocialLink } from "@/services/catalysts/types";

/** The catalyst list's types live in `services/catalysts` (one definition); re-exported for the legacy callers. */
export { SOCIAL_PLATFORMS } from "@/services/catalysts/types";
export type { NominationCatalyst, SocialLink, SocialPlatform } from "@/services/catalysts/types";

interface CatalystsResponse {
  success: boolean;
  data: {
    catalysts: NominationCatalyst[];
  };
}

const fetcher = async (url: string): Promise<CatalystsResponse> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch catalysts");
  }
  return res.json();
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useNominationCatalysts(
  podcastId: string | undefined,
  nomineeIdentifier: string | undefined,
  ssrFallback?: NominationCatalyst[]
) {
  const apiUrl =
    podcastId && nomineeIdentifier
      ? `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/catalysts`
      : null;

  const { data, error, isLoading, mutate } = useSWR<CatalystsResponse>(apiUrl, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
    fallbackData: ssrFallback
      ? { success: true, data: { catalysts: ssrFallback } }
      : undefined,
  });

  const createCatalyst = async (catalystData: {
    name: string;
    image_url?: string;
    social_url?: string;
    social_links?: SocialLink[];
    descriptor?: string;
    comment?: string;
    supported?: boolean;
    support_proof_url?: string;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();

    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/catalysts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify(catalystData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to create catalyst");
    }

    const result = await res.json();
    mutate();
    return result.data.catalyst;
  };

  const updateCatalyst = async (catalystData: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    social_links?: SocialLink[];
    descriptor?: string | null;
    comment?: string | null;
    supported?: boolean;
    support_proof_url?: string | null;
    display_order?: number;
  }): Promise<NominationCatalyst> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();

    const { id, ...rest } = catalystData;
    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/catalysts`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ catalyst_id: id, ...rest }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to update catalyst");
    }

    const result = await res.json();
    mutate();
    return result.data.catalyst;
  };

  const deleteCatalyst = async (id: string): Promise<void> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();

    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/catalysts`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ catalyst_id: id }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to delete catalyst");
    }

    mutate();
  };

  const reorderCatalysts = async (catalysts: { id: string; display_order: number }[]): Promise<void> => {
    if (!podcastId || !nomineeIdentifier) {
      throw new Error("Missing podcast ID or nominee identifier");
    }

    const accessToken = await getFEAccessToken();

    const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeIdentifier.replace(/^@/, ""))}/catalysts`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify({ catalysts }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to reorder catalysts");
    }

    mutate();
  };

  return {
    catalysts: data?.data?.catalysts || [],
    isLoading,
    error,
    mutate,
    createCatalyst,
    updateCatalyst,
    deleteCatalyst,
    reorderCatalysts,
  };
}
