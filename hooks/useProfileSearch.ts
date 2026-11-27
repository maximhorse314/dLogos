import { useState, useCallback, useEffect, useRef } from "react";
import { Profile } from "@/interfaces/petition";
import { ApiResponse } from "@/types/api";

interface UseProfileSearchResult {
  profiles: Profile[];
  loading: boolean;
  error: string | null;
  searchProfiles: (query: string, isKol?: boolean) => void;
  clearResults: () => void;
}

export function useProfileSearch(): UseProfileSearchResult {
  const [profiles, setProfiles] = useState<Profile[]>([]);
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

  const searchProfiles = useCallback(async (query: string, isKol: boolean = true) => {
    const trimmedQuery = query.trim();
    
    // Only search if query has at least 2 characters
    if (trimmedQuery.length < 2) {
      // Cancel any pending requests when query becomes too short
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      setProfiles([]);
      setError(null);
      setLoading(false);
      return;
    }

    // Cancel previous request if it exists
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    // Create new abort controller for this request
    const newAbortController = new AbortController();
    abortControllerRef.current = newAbortController;

    setLoading(true);
    setError(null);

    try {
      // Build query params
      const params = new URLSearchParams();
      
      // Determine if searching by X handle (starts with @) or by name
      if (trimmedQuery.startsWith("@")) {
        params.append("x_handle", trimmedQuery);
      } else {
        params.append("name", trimmedQuery);
      }

      // Add is_kol parameter
      params.append("is_kol", isKol.toString());

      const response = await fetch(`/api/v2/profiles/search?${params.toString()}`, {
        signal: newAbortController.signal
      });

      if (!response.ok) {
        throw new Error("Failed to search profiles");
      }

      const result: ApiResponse<Profile[]> = await response.json();

      if (!result.success) {
        throw new Error(result.error || "Search failed");
      }

      setProfiles(result.data || []);
    } catch (err) {
      // Don't show error if request was aborted (user is still typing)
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      
      console.error("Profile search error:", err);
      setError(err instanceof Error ? err.message : "Failed to search profiles");
      setProfiles([]);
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
    setProfiles([]);
    setError(null);
    setLoading(false);
  }, []);

  return {
    profiles,
    loading,
    error,
    searchProfiles,
    clearResults,
  };
} 
