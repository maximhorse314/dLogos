// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useState, useMemo } from "react";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { toast } from "@/components/ui/use-toast";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";
import { KOLMoment } from "@/interfaces/kol";

// SWR mutation for creating KOL moments
const createKOLMomentAction = async (
  url: string,
  { arg }: { arg: { data: any; accessToken: string } }
) => {
  const { accessToken, data } = arg;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    throw new Error("Failed to create KOL moment");
  }
  return await response.json();
};

/**
 * Custom hook to get and update KOL moments for a given xHandle
 * @param xHandle - The X handle of the KOL
 * @returns Object with moments, loading, error, and createMoment function
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export const useKOLMoments = (xHandle: string) => {
  const { userSignedIn, userInfo } = useAuthState();
  const [isProcessing, setIsProcessing] = useState(false);

  const statusParams = encodeURIComponent(["approved", "pending"].join(","));
  const apiUrl = useMemo(() => {
    const url = xHandle ? `/api/v2/kols/moments?x_handle=${encodeURIComponent(xHandle)}&status=${statusParams}` : null;
    return url;
  }, [xHandle, statusParams]);

  const fetcher = async (url: string) => {
    let accessToken: string | undefined;
    try {
      accessToken = await getFEAccessToken();
    } catch (error) {
      // If no access token available, continue without authentication
      // This allows unauthenticated users to view approved moments
      console.log("No access token available, proceeding without authentication");
    }

    try {
      const res = await fetch(url, {
        headers:
          accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        credentials: "include",
      });
      const json = await res.json();
      return json;
    } catch (err) {
      console.error("[useKOLMoments] Fetcher error:", err);
      throw err;
    }
  };

  const { data, error, isLoading, mutate } = useSWR(
    apiUrl,
    fetcher,
    {
      revalidateOnFocus: true,
      fallbackData: { data: { moments: [] } },
    }
  );

  // SWR mutation for creating moments
  const { trigger: createMoment } = useSWRMutation(
    apiUrl ?? "",
    createKOLMomentAction,
    {
      populateCache: false,
      revalidate: false,
    }
  );

  // Create a new KOL moment
  const handleCreateMoment = async (momentData: any) => {
    if (!userSignedIn || !userInfo?.id) {
      toast({
        title: "Authentication required",
        description: "Please log in to submit a moment.",
        variant: "destructive",
      });
      return;
    }
    if (isProcessing) return;
    setIsProcessing(true);

    // Optimistic update for create (add moment)
    const optimisticId = `optimistic-${Date.now()}`;
    const optimisticMoment: KOLMoment = {
      id: optimisticId,
      x_handle: xHandle,
      fan_id: userInfo.id,
      asset_url: momentData.asset_url,
      why_submitted: momentData.why_submitted,
      status: "pending",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    mutate(
      (current: any) => {
        // Insert at the top (newest first)
        const prev = current?.data?.moments ?? [];
        return {
          ...current,
          data: {
            ...current.data,
            moments: [optimisticMoment, ...prev],
          },
        };
      },
      false
    );

    try {
      const accessToken = await getFEAccessToken();
      if (!accessToken) {
        toast({
          title: "Authentication required",
          description: "Please log in to submit a moment.",
          variant: "destructive",
        });
        setIsProcessing(false);
        // Rollback optimistic update
        mutate((current: any) => {
          const prev = current?.data?.moments ?? [];
          return {
            ...current,
            data: {
              ...current.data,
              moments: prev.filter((m: any) => m.id !== optimisticId),
            },
          };
        }, false);
        return;
      }
      const result = await createMoment({ data: momentData, accessToken });
      // Replace optimistic moment with real one
      if (optimisticId && result?.data) {
        mutate((current: any) => {
          const prev = current?.data?.moments ?? [];
          return {
            ...current,
            data: {
              ...current.data,
              moments: [result.data, ...prev.filter((m: any) => m.id !== optimisticId)],
            },
          };
        }, false);
      }
      toast({
        title: "Moment submitted!",
        description: "Your moment was submitted for review.",
      });
      mutate(); // Revalidate moments
    } catch (err) {
      console.error("Error creating KOL moment:", err);
      toast({
        title: "Error",
        description: "Failed to create moment. Please try again.",
        variant: "destructive",
      });
      // Rollback optimistic update if failed
      mutate((current: any) => {
        const prev = current?.data?.moments ?? [];
        return {
          ...current,
          data: {
            ...current.data,
            moments: prev.filter((m: any) => m.id !== optimisticId),
          },
        };
      }, false);
    } finally {
      setIsProcessing(false);
    }
  };

  return {
    moments: data?.data?.moments ?? [],
    totalMomentsCount: data?.data?.totalMomentsCount ?? 0,
    isLoading,
    error,
    isProcessing,
    createMoment: handleCreateMoment,
    mutate, // expose mutate for manual revalidation
  };
};
