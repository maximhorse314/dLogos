// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useState, useCallback } from "react";

// Types for the research dossier
interface ContrarianIdea {
  idea: string;
  context: string;
  source_url?: string;
}

interface KeyMoment {
  timestamp?: string;
  description: string;
}

interface BestContent {
  title: string;
  url: string;
  type: "interview" | "talk" | "podcast" | "video" | "article";
  key_moments: KeyMoment[];
  why_notable: string;
}

interface UnderappreciatedWork {
  title: string;
  description: string;
  url?: string;
  why_underappreciated: string;
}

interface PotentialQuestion {
  question: string;
  why_unlocks_new_territory: string;
}

interface Differentiation {
  obvious_choice: string;
  what_makes_them_different: string;
  unique_angle: string;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface GuestResearchDossier {
  id: string;
  podcast_id: string;
  x_handle: string;
  contrarian_ideas: ContrarianIdea[];
  best_content: BestContent[];
  underappreciated_work: UnderappreciatedWork[];
  potential_questions: PotentialQuestion[];
  differentiation: Differentiation | null;
  generated_at: string | null;
  generated_by: string | null;
  model_used: string | null;
  created_at: string;
  updated_at: string;
}

// Fetcher for SWR
const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    if (response.status === 404) {
      return { success: true, data: null };
    }
    throw new Error("Failed to fetch research");
  }
  return response.json();
};

interface UseGuestResearchOptions {
  podcastId: string;
  xHandle: string;
  enabled?: boolean;
}

interface UseGuestResearchReturn {
  dossier: GuestResearchDossier | null;
  isLoading: boolean;
  isGenerating: boolean;
  error: Error | null;
  generate: () => Promise<GuestResearchDossier | null>;
  regenerate: () => Promise<GuestResearchDossier | null>;
  mutate: () => void;
}

/**
 * Hook for fetching and generating guest research dossiers
 * @param options.podcastId - The podcast UUID
 * @param options.xHandle - The guest's X handle
 * @param options.enabled - Whether to fetch data (default: true)
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useGuestResearch({
  podcastId,
  xHandle,
  enabled = true,
}: UseGuestResearchOptions): UseGuestResearchReturn {
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<Error | null>(null);

  // Normalize the handle
  const normalizedHandle = xHandle?.toLowerCase().replace(/^@/, "") || "";

  // Build the API URL
  const apiUrl =
    podcastId && normalizedHandle && enabled
      ? `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(
          normalizedHandle
        )}/research`
      : null;

  // Fetch existing research
  const { data, error, isLoading, mutate } = useSWR(apiUrl, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
  });

  // Extract dossier from response
  const dossier: GuestResearchDossier | null = data?.data || null;

  // Generate new research
  const generateResearch = useCallback(async (): Promise<GuestResearchDossier | null> => {
    if (!podcastId || !normalizedHandle) {
      return null;
    }

    setIsGenerating(true);
    setGenerateError(null);

    try {
      const response = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(
          normalizedHandle
        )}/research`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || errorData.error || "Failed to generate research");
      }

      const result = await response.json();

      // Revalidate the SWR cache
      mutate();

      return result.data as GuestResearchDossier;
    } catch (err) {
      const error = err instanceof Error ? err : new Error("Unknown error");
      setGenerateError(error);
      throw error;
    } finally {
      setIsGenerating(false);
    }
  }, [podcastId, normalizedHandle, mutate]);

  return {
    dossier,
    isLoading,
    isGenerating,
    error: error || generateError,
    generate: generateResearch,
    regenerate: generateResearch, // Same function, regenerate just generates fresh
    mutate,
  };
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export default useGuestResearch;
