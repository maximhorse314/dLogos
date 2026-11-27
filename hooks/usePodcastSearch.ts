import { useState, useCallback, useEffect, useRef } from "react";
import { PodcastBase } from "@/interfaces/podcast";
import { ApiResponse } from "@/types/api";

interface PodcastSearchResult extends PodcastBase {
  image_url?: string;
}

interface UsePodcastSearchResult {
  podcasts: PodcastSearchResult[];
  loading: boolean;
  error: string | null;
  searchPodcasts: (query: string) => void;
  clearResults: () => void;
}

export function usePodcastSearch(): UsePodcastSearchResult {
  const [podcasts, setPodcasts] = useState<PodcastSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const searchPodcasts = useCallback(async (query: string) => {
    const trimmedQuery = query.trim();

    if (trimmedQuery.length < 2) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setPodcasts([]);
      setError(null);
      setLoading(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const newAbortController = new AbortController();
    abortControllerRef.current = newAbortController;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.append("search", trimmedQuery);
      params.append("limit", "25");

      const response = await fetch(`/api/v2/podcasts?${params.toString()}`, {
        signal: newAbortController.signal,
      });

      if (!response.ok) {
        throw new Error("Failed to search podcasts");
      }

      const result: ApiResponse<{ podcasts: PodcastSearchResult[] }> = await response.json();

      if (!result.success) {
        throw new Error(result.error || "Search failed");
      }

      setPodcasts(result.data?.podcasts || []);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }

      console.error("Podcast search error:", err);
      setError(err instanceof Error ? err.message : "Failed to search podcasts");
      setPodcasts([]);
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }, []);

  const clearResults = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setPodcasts([]);
    setError(null);
    setLoading(false);
  }, []);

  return {
    podcasts,
    loading,
    error,
    searchPodcasts,
    clearResults,
  };
}
