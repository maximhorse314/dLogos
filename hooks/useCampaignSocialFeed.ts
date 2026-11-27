// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMemo, useState, useEffect } from "react";
import useSWR from "swr";
import { getFEAccessToken } from "@/utils/auth";
import type { SocialFeedResponse, UpdateMomentRequest } from "@/interfaces/campaignSocialFeed";

type AuthedKey = [string, string];

async function fetchAuthedJson([url, token]: AuthedKey): Promise<SocialFeedResponse> {
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}`, "cache-control": "no-cache" } });
  const json = await resp.json();
  if (!resp.ok || !json?.success) throw new Error(json?.message || json?.error || `Request failed (${resp.status})`);
  return json.data as SocialFeedResponse;
}

function useAccessToken() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getFEAccessToken().then((t) => !cancelled && setToken(t)).catch(() => !cancelled && setToken(null));
    return () => { cancelled = true; };
  }, []);
  return token;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface UseCampaignSocialFeedParams {
  podcastSlug: string;
  xHandle: string;
  status: "active" | "shared" | "dismissed" | "all";
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useCampaignSocialFeed({ podcastSlug, xHandle, status }: UseCampaignSocialFeedParams) {
  const token = useAccessToken();

  const swrKey = useMemo<AuthedKey | null>(() => {
    if (!token || !podcastSlug || !xHandle) return null;
    const qs = new URLSearchParams({ podcastSlug, xHandle, status });
    return [`/api/v2/admin/social-feed?${qs.toString()}`, token];
  }, [token, podcastSlug, xHandle, status]);

  const { data, error, isLoading, mutate } = useSWR<SocialFeedResponse>(swrKey, fetchAuthedJson, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });

  async function patchMoment(body: UpdateMomentRequest) {
    if (!token) throw new Error("Not authenticated");
    const resp = await fetch(`/api/v2/admin/social-feed/moments/${encodeURIComponent(body.momentKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const json = await resp.json();
    if (!resp.ok || !json?.success) throw new Error(json?.message || json?.error || "Failed to update moment");
    await mutate();
    return json.data;
  }

  return {
    moments: data?.moments ?? [],
    config: data?.config ?? { milestoneStart: 200, milestoneInterval: 100 },
    isLoading,
    error,
    mutate,
    patchMoment,
    token,
  };
}
