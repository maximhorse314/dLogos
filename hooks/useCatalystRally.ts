import { useCallback, useState } from "react";

const BROWSER_ID_KEY = "dlogos_browser_id";

function getOrCreateBrowserId(): string {
  if (typeof window === "undefined") return "ssr-no-id";
  let id = window.localStorage.getItem(BROWSER_ID_KEY);
  if (!id) {
    id = (typeof crypto !== "undefined" && "randomUUID" in crypto)
      ? crypto.randomUUID()
      : `b-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(BROWSER_ID_KEY, id);
  }
  return id;
}

interface UseCatalystRallyArgs {
  podcastId: string;
  xHandle: string;
  catalystId: string;
  initialCount?: number;
}

export function useCatalystRally({
  podcastId,
  xHandle,
  catalystId,
  initialCount = 0,
}: UseCatalystRallyArgs) {
  const [rallyCount, setRallyCount] = useState<number>(initialCount);
  const [isRallying, setIsRallying] = useState(false);
  const [hasRallied, setHasRallied] = useState(false);

  const rally = useCallback(async () => {
    if (isRallying) return;
    setIsRallying(true);
    try {
      const dedupe_key = getOrCreateBrowserId();
      const handle = xHandle.replace(/^@/, "");
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/nominations/${handle}/catalysts/${catalystId}/rally`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dedupe_key }),
        }
      );
      if (!res.ok) {
        throw new Error("Failed to rally");
      }
      const json = await res.json();
      const next = json?.data?.rally_count;
      if (typeof next === "number") setRallyCount(next);
      setHasRallied(true);
    } finally {
      setIsRallying(false);
    }
  }, [podcastId, xHandle, catalystId, isRallying]);

  return { rallyCount, rally, isRallying, hasRallied };
}
