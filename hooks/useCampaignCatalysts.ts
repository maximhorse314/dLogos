// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type { CampaignCatalyst } from "@/interfaces/campaign";

interface UseCampaignCatalystsResult {
  catalysts: CampaignCatalyst[];
  isLoading: boolean;
  error: Error | undefined;
  mutate: () => void;
  createCatalyst: (data: {
    name: string;
    image_url?: string;
    social_url?: string;
    descriptor?: string;
    display_order?: number;
  }) => Promise<CampaignCatalyst>;
  updateCatalyst: (data: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    descriptor?: string | null;
    display_order?: number;
  }) => Promise<CampaignCatalyst>;
  deleteCatalyst: (id: string) => Promise<void>;
  reorderCatalysts: (catalysts: { id: string; display_order: number }[]) => Promise<void>;
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch catalysts");
  }
  const data = await res.json();
  return data.data?.catalysts || [];
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useCampaignCatalysts(campaignSlug: string): UseCampaignCatalystsResult {
  const apiUrl = `/api/v2/campaigns/${campaignSlug}/catalysts`;

  const { data, error, isLoading, mutate } = useSWR<CampaignCatalyst[]>(
    campaignSlug ? apiUrl : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  const createCatalyst = async (createData: {
    name: string;
    image_url?: string;
    social_url?: string;
    descriptor?: string;
    display_order?: number;
  }): Promise<CampaignCatalyst> => {
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(createData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to create catalyst");
    }

    const result = await res.json();
    mutate(); // Revalidate the list
    return result.data.catalyst;
  };

  const updateCatalyst = async (updateData: {
    id: string;
    name?: string;
    image_url?: string | null;
    social_url?: string | null;
    descriptor?: string | null;
    display_order?: number;
  }): Promise<CampaignCatalyst> => {
    const res = await fetch(apiUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updateData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to update catalyst");
    }

    const result = await res.json();
    mutate(); // Revalidate the list
    return result.data.catalyst;
  };

  const deleteCatalyst = async (id: string): Promise<void> => {
    const res = await fetch(apiUrl, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to delete catalyst");
    }

    mutate(); // Revalidate the list
  };

  const reorderCatalysts = async (catalysts: { id: string; display_order: number }[]): Promise<void> => {
    const res = await fetch(apiUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ catalysts }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to reorder catalysts");
    }

    mutate(); // Revalidate the list
  };

  return {
    catalysts: data || [],
    isLoading,
    error,
    mutate,
    createCatalyst,
    updateCatalyst,
    deleteCatalyst,
    reorderCatalysts,
  };
}
