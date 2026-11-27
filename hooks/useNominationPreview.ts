import { imageUrlOr } from "@/lib/images/renderable";
import { useState, useEffect, useRef } from "react";
import { getNominationSeoImageUrl } from "@/utils/utils";

const checkImageExists = async (url: string): Promise<boolean> => {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return response.ok && response.status === 200;
  } catch (error) {
    return false;
  }
};

export function useNominationPreview(
  podcastSlug: string | null | undefined,
  xHandle: string | null | undefined,
  fallbackImageUrl: string | null | undefined,
  pollDurationMs = 30_000, // fallback after 30 seconds
  initialImageUrl: string | null | undefined = null,
  enabled = true,
) {
  const [imageUrl, setImageUrl] = useState<string | null>(initialImageUrl ?? null);
  const fallbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const nominationSeoImageUrl = getNominationSeoImageUrl(podcastSlug, xHandle);

  // Reset when podcastSlug or xHandle changes (while rendering the new pair), and drop the old
  // pair's fallback timer.
  const [syncedFor, setSyncedFor] = useState({ podcastSlug, xHandle });
  if (syncedFor.podcastSlug !== podcastSlug || syncedFor.xHandle !== xHandle) {
    setSyncedFor({ podcastSlug, xHandle });
    setImageUrl(null);
  }
  useEffect(() => {
    if (fallbackTimeoutRef.current) {
      clearTimeout(fallbackTimeoutRef.current);
      fallbackTimeoutRef.current = null;
    }
  }, [podcastSlug, xHandle]);

  const shouldPoll = enabled && nominationSeoImageUrl && !imageUrl;

  // Poll for image until found or timeout
  useEffect(() => {
    if (!shouldPoll) return;

    let pollInterval: NodeJS.Timeout | null = null;

    const poll = async () => {
      const exists = await checkImageExists(nominationSeoImageUrl!);
      if (exists) {
        setImageUrl(nominationSeoImageUrl!);
        if (pollInterval) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
        if (fallbackTimeoutRef.current) {
          clearTimeout(fallbackTimeoutRef.current);
          fallbackTimeoutRef.current = null;
        }
      }
    };

    poll();

    pollInterval = setInterval(poll, 1000);

    // Fallback timer: use fallback image if real image doesn't arrive in time
    fallbackTimeoutRef.current = setTimeout(() => {
      if (!imageUrl) {
        setImageUrl(imageUrlOr(fallbackImageUrl));
      }
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
      fallbackTimeoutRef.current = null;
    }, pollDurationMs);

    return () => {
      if (pollInterval) {
        clearInterval(pollInterval);
      }
      if (fallbackTimeoutRef.current) {
        clearTimeout(fallbackTimeoutRef.current);
        fallbackTimeoutRef.current = null;
      }
    };
  }, [shouldPoll, nominationSeoImageUrl, imageUrl, fallbackImageUrl, pollDurationMs]);

  return imageUrl;
}
