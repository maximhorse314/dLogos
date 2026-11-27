// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState } from "react";
import useSWRMutation from "swr/mutation";
import { PetitionBacker } from "@/interfaces/petition";

import { getFEAccessToken} from "@/utils/auth";

interface PledgeData {
  amount: number;
  is_public: boolean;
}

// SWR mutation function for creating pledges
const pledgeAction = async (url: string, { arg }: { arg: { data: PledgeData; accessToken: string } }) => {
  const { data: pledgeData, accessToken } = arg;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { "Authorization": `Bearer ${accessToken}` })
    },
    body: JSON.stringify(pledgeData),
  });

  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.message || result.error || `HTTP error! status: ${response.status}`);
  }

  const result = await response.json();
  
  if (!result.success) {
    throw new Error(result.message || result.error || "Failed to create pledge");
  }

  return result.data;
};

interface UsePetitionPledgeReturn {
  handlePledge: (data: PledgeData) => Promise<PetitionBacker | null>;
  isPledging: boolean;
  error: string | null;
  data: PetitionBacker | null;
  reset: () => void;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function usePetitionPledge(petitionSlug: string): UsePetitionPledgeReturn {
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<PetitionBacker | null>(null);

  const { trigger: createPledge, isMutating: isPledging } = useSWRMutation(
    `/api/v2/petitions/${petitionSlug}/pledge`,
    pledgeAction,
    {
      populateCache: false,
      revalidate: false
    }
  );

  const handlePledge = async (pledgeData: PledgeData): Promise<PetitionBacker | null> => {
    if (!petitionSlug) {
      setError("Petition slug is required");
      return null;
    }

    setError(null);

    try {
      const accessToken = await getFEAccessToken();
      const result = await createPledge({ 
        data: pledgeData, 
        accessToken 
      });
      
      setData(result);
      return result;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "An unexpected error occurred";
      setError(errorMessage);
      console.error("Error creating pledge:", err);
      return null;
    }
  };

  const reset = () => {
    setError(null);
    setData(null);
  };

  return {
    handlePledge,
    isPledging,
    error,
    data,
    reset,
  };
}
