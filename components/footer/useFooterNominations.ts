import { useQuery } from "@tanstack/react-query";
import { siteFooterKeys } from "@/lib/queryKeys";
import { artThumb } from "@/prototypes/delphi-landing/components/hooks";
import {
  toCollagePool,
  toFooterNominations,
  type CollagePool,
  type CollageShowRow,
  type CollageSpeakerRow,
  type FeaturedNominationRow,
  type FooterNomination,
} from "./footerLogic";

async function fetchFeatured(): Promise<FooterNomination[]> {
  const res = await fetch("/api/v2/explore/featured-nominations");
  if (!res.ok) throw new Error(`featured-nominations ${res.status}`);
  const body = (await res.json()) as { success?: boolean; data?: { nominations?: FeaturedNominationRow[] } };
  if (!body.success) throw new Error("featured-nominations failed");
  return toFooterNominations(body.data?.nominations ?? []);
}

/**
 * The admin-pinned nominations the footer rotates through. `enabled` lets the
 * footer wait until it is near the viewport, so a page read top to middle never
 * pays for a request only the bottom of the page uses.
 */
export function useFooterNominations(enabled: boolean) {
  return useQuery({
    queryKey: siteFooterKeys.featured,
    queryFn: fetchFeatured,
    enabled,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}

async function fetchRows<T>(url: string, pick: (data: Record<string, unknown>) => unknown): Promise<T[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  const body = (await res.json()) as { success?: boolean; data?: Record<string, unknown> };
  if (!body.success || !body.data) throw new Error(`${url} failed`);
  const rows = pick(body.data);
  return Array.isArray(rows) ? (rows as T[]) : [];
}

/**
 * Trending speakers and shows for the collage: the last 30 days' most-voted,
 * a wider and fresher set than the admin pins the strip carries.
 */
export function useFooterCollage(enabled: boolean) {
  return useQuery({
    queryKey: siteFooterKeys.collage,
    queryFn: async (): Promise<CollagePool> => {
      const [speakers, shows] = await Promise.all([
        fetchRows<CollageSpeakerRow>("/api/v2/kols?sort_by=votes_count_period&limit=40", (d) => d.kols),
        fetchRows<CollageShowRow>("/api/v2/podcasts?sort_by=votes_count_period&limit=40", (d) => d.podcasts),
      ]);
      return toCollagePool(speakers, shows, (url) => artThumb(url, 240));
    },
    enabled,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}
