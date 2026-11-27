// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import type { CampaignUpdate } from "@/interfaces/campaign";

interface UseCampaignUpdatesResult {
  updates: CampaignUpdate[];
  isLoading: boolean;
  error: Error | undefined;
  mutate: () => void;
  createUpdate: (data: { display_name: string; content: string }) => Promise<CampaignUpdate>;
  updateUpdate: (data: { id: string; display_name?: string; content?: string }) => Promise<CampaignUpdate>;
  deleteUpdate: (id: string) => Promise<void>;
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error("Failed to fetch updates");
  }
  const data = await res.json();
  return data.data?.updates || [];
};

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useCampaignUpdates(campaignSlug: string): UseCampaignUpdatesResult {
  const apiUrl = `/api/v2/campaigns/${campaignSlug}/updates`;

  const { data, error, isLoading, mutate } = useSWR<CampaignUpdate[]>(
    campaignSlug ? apiUrl : null,
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 30000,
    }
  );

  const createUpdate = async (createData: { display_name: string; content: string }): Promise<CampaignUpdate> => {
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(createData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to create update");
    }

    const result = await res.json();
    mutate(); // Revalidate the list
    return result.data.update;
  };

  const updateUpdate = async (updateData: { id: string; display_name?: string; content?: string }): Promise<CampaignUpdate> => {
    const res = await fetch(apiUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updateData),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to update");
    }

    const result = await res.json();
    mutate(); // Revalidate the list
    return result.data.update;
  };

  const deleteUpdate = async (id: string): Promise<void> => {
    const res = await fetch(apiUrl, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });

    if (!res.ok) {
      const errorData = await res.json();
      throw new Error(errorData.error || "Failed to delete update");
    }

    mutate(); // Revalidate the list
  };

  return {
    updates: data || [],
    isLoading,
    error,
    mutate,
    createUpdate,
    updateUpdate,
    deleteUpdate,
  };
}
