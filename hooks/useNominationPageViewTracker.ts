import { useEffect, useRef } from "react";

interface UseNominationPageViewTrackerOptions {
  podcastId?: string;
  xHandle?: string | null;
  enabled?: boolean;
  onSuccess?: (count: number) => void;
  onError?: (error: Error) => void;
}

/**
 * Hook that tracks a page view when the component mounts.
 * Fires once per page load (not per re-render).
 * No authentication required - tracks all visitors.
 *
 * @param options - Configuration object
 * @param options.podcastId - The podcast UUID
 * @param options.xHandle - The nominee's X handle
 * @param options.enabled - Whether tracking is enabled (default: true)
 * @param options.onSuccess - Callback on successful tracking
 * @param options.onError - Callback on tracking error
 */
export function useNominationPageViewTracker(
  options: UseNominationPageViewTrackerOptions
): void {
  const { podcastId, xHandle, enabled = true, onSuccess, onError } = options;
  const hasTracked = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  onSuccessRef.current = onSuccess;
  onErrorRef.current = onError;

  useEffect(() => {
    // Only track once per page load
    if (hasTracked.current) return;

    // Don't track if disabled or missing required data
    if (!enabled || !podcastId || !xHandle) return;

    // Mark as tracked immediately to prevent double-tracking
    hasTracked.current = true;

    // Fire and forget - don't block rendering
    const trackPageView = async () => {
      try {
        const response = await fetch("/api/v2/nomination-page-views", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            podcast_id: podcastId,
            x_handle: xHandle,
          }),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || errorData.error || "Failed to track page view");
        }

        const result = await response.json();
        onSuccessRef.current?.(result.data?.count || 0);
      } catch (error) {
        console.error("Error tracking page view:", error);
        onErrorRef.current?.(error as Error);
        // Don't throw - page view tracking should not break the page
      }
    };

    trackPageView();
  }, [podcastId, xHandle, enabled]);
}
