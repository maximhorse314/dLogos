// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { guestPageKeys } from "@/lib/queryKeys";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface CustomShareTemplateRow {
  slot: number;
  image_url: string;
  width: number | null;
  height: number | null;
  hero_order: number | null;
}

interface ApiEnvelope<T> { success: boolean; error: string | null; data: T | null }

interface UseCustomShareTemplatesOptions {
  podcastId?: string | null;
  /**
   * The value that goes in the URL. The endpoint resolves a profile slug OR a
   * legacy x_handle (`resolveNomineeProfileId`), so either works.
   */
  identifier?: string | null;
  /**
   * The CACHE identity, when it differs from the identifier. The nomination
   * page addresses every guestPageKeys entry by the nominee's slug, but passes
   * the display handle as the identifier — so without this the SSR seed (keyed
   * on the slug) and this query (keyed on the handle) would be two entries and
   * the hero would fetch its carousel after hydration. That post-hydration
   * swap between the default block and the carousel was this page's largest
   * layout shift, so the two keys matching is load-bearing, not tidiness.
   * Defaults to `identifier` for callers that have only one.
   */
  cacheKey?: string | null;
}

/**
 * The admin-uploaded hero-carousel slides for one nomination.
 *
 * Seeded server-side from the core bundle's `share_templates`, so whether this
 * nomination HAS carousel cards is known at first paint and the hero never
 * swaps layout after hydration.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationCustomShareTemplates(
  options: UseCustomShareTemplatesOptions = {}
) {
  const { podcastId, identifier } = options;
  const cacheKey = options.cacheKey ?? identifier;
  const queryClient = useQueryClient();
  const queryKey = guestPageKeys.customShareTemplates(podcastId ?? "", cacheKey ?? "");

  const query = useQuery<CustomShareTemplateRow[]>({
    queryKey,
    queryFn: async () => {
      const res = await fetch(
        `/api/v2/podcasts/${podcastId}/guests/${encodeURIComponent(identifier as string)}/share-templates`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as ApiEnvelope<CustomShareTemplateRow[]>;
      if (!json.success) throw new Error(json.error ?? "Unknown error");
      return json.data ?? [];
    },
    enabled: !!podcastId && !!identifier,
  });

  return {
    templates: query.data ?? [],
    isLoading: query.isLoading,
    error: (query.error as Error | null) ?? null,
    refetch: () => queryClient.invalidateQueries({ queryKey }),
  };
}
