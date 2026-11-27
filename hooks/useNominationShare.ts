import { useCallback, useState, useEffect } from "react";
import { useAuthState } from "@/hooks/useAuthState";

import { getFEAccessToken } from "@/utils/auth";
import { SharePlatform } from "@/interfaces/podcast";

interface UseNominationShareOptions {
  podcastId: string;
  xHandle: string;
  onSuccess?: () => void;
  onError?: (error: Error) => void;
}

interface UseNominationShareResult {
  trackShare: (platform: SharePlatform) => Promise<boolean>;
  isTracking: boolean;
  canTrack: boolean;
}

/**
 * Hook for recording nomination share actions.
 * Only tracks shares for authenticated users, silently succeeds for unauthenticated.
 *
 * @param options.podcastId - The podcast ID for this nomination
 * @param options.xHandle - The X handle of the nominated guest
 * @param options.onSuccess - Optional callback when tracking succeeds
 * @param options.onError - Optional callback when tracking fails (share still proceeds)
 *
 * @returns Object with trackShare function, isTracking state, and canTrack flag
 */
export function useNominationShare(options: UseNominationShareOptions): UseNominationShareResult {
  const { podcastId, xHandle, onSuccess, onError } = options;
  const { userSignedIn } = useAuthState();
  const [isTracking, setIsTracking] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);

  // Get access token when user is signed in
  useEffect(() => {
    if (userSignedIn) {
      getFEAccessToken()
        .then(setAccessToken)
        .catch(() => setAccessToken(null));
    } else {
      setAccessToken(null);
    }
  }, [userSignedIn]);

  /**
   * Record a share action.
   * @param platform - The platform used for sharing
   * @returns Promise<boolean> - true if tracked successfully (or user not logged in), false on error
   */
  const trackShare = useCallback(
    async (platform: SharePlatform): Promise<boolean> => {
      // If user is not logged in or no access token, silently succeed (don't block sharing)
      if (!userSignedIn || !accessToken) {
        return true;
      }

      // Don't track if missing required data
      if (!podcastId || !xHandle) {
        return true;
      }

      setIsTracking(true);

      try {
        const response = await fetch("/api/v2/nomination-shares", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            podcast_id: podcastId,
            x_handle: xHandle,
            platform,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || errorData.error || "Failed to track share");
        }

        onSuccess?.();
        return true;
      } catch (error) {
        console.error("Error tracking share:", error);
        onError?.(error as Error);
        // Return true anyway - don't block the share action due to tracking failure
        return true;
      } finally {
        setIsTracking(false);
      }
    },
    [userSignedIn, accessToken, podcastId, xHandle, onSuccess, onError]
  );

  return {
    trackShare,
    isTracking,
    canTrack: userSignedIn && !!accessToken,
  };
}
