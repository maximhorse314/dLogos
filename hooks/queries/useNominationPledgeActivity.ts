import { useQuery } from "@tanstack/react-query";
import { pledgeKeys } from "@/lib/queryKeys";

/**
 * Publishable pledge activity for ONE nomination, read client-side (P6a U5).
 *
 * ## Why client-side, and why that is a decision rather than a shortcut
 *
 * The guest page's `getServerSideProps` holds the ANON client, and
 * `podcast_pledges` plus every pledge RPC is REVOKEd from anon. So the SSR
 * activity assembly cannot carry a pledge source. The repo's own precedent for
 * exactly this is the BOOST rows on that page: a `useMemo` prepending
 * `{ type: "pledge", boosted: true }` onto the same union the renderers already
 * handle. Pledges follow it. The alternatives were minting a service-role client
 * inside a public page's SSR (a privilege escalation for one decorative row) or
 * granting a pledge RPC to anon (breaking the P0 convention).
 *
 * CONSEQUENCE: a pledge row is not in the guest page's server-rendered HTML,
 * exactly as a boost row is not today.
 *
 * ## What comes back
 *
 * Rows the route's RPC judged publishable via `pledge_on_leaderboard`: a backer
 * who chose privacy is ABSENT rather than anonymised, and a declined charge is
 * absent too. Nothing is re-filtered here — a second definition of "publishable"
 * in client code is how the two drift apart.
 *
 * TanStack rather than SWR, per the standard for net-new fetching.
 */

export interface NominationPledgeActivityRow {
  pledge_id: string;
  display_name: string | null;
  /** RAW `profiles.image_url`. Resolve through the avatar chain before proxying
   *  (g66/g67) — a bare filename otherwise renders the podcast placeholder on a
   *  person's face. */
  avatar_url: string | null;
  total_amount_cents: number | string | null;
  created_at: string;
  podcast_name: string | null;
  podcast_slug: string | null;
  nominee_name: string | null;
  nominee_slug: string | null;
  nominee_x_handle: string | null;
}

export function useNominationPledgeActivity({
  podcastId,
  nomineeProfileId,
  xHandle,
  limit = 10,
  enabled = true,
}: {
  podcastId?: string | null;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
  limit?: number;
  enabled?: boolean;
}) {
  // The route REFUSES a request with no nominee (a show-wide answer presented as
  // one guest's is the S9 defect), so the query stays disabled rather than
  // firing a request that can only 400.
  const hasNominee = Boolean(nomineeProfileId || xHandle);
  const isEnabled = Boolean(enabled && podcastId && hasNominee);

  const query = useQuery({
    queryKey: pledgeKeys.nominationActivity(podcastId ?? null, nomineeProfileId ?? xHandle ?? null, limit),
    enabled: isEnabled,
    // A decorative feed on a page that changes by the minute; the route carries
    // its own short shared cache.
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
    queryFn: async (): Promise<NominationPledgeActivityRow[]> => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (nomineeProfileId) params.set("nominee_profile_id", nomineeProfileId);
      else if (xHandle) params.set("x_handle", xHandle);
      const res = await fetch(`/api/v2/podcasts/${podcastId}/pledge-activity?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || "pledge_activity_read_failed");
      }
      return (json.data?.activity ?? []) as NominationPledgeActivityRow[];
    },
  });

  return {
    // An empty array on failure as well as on "no pledges". A decorative money
    // feed must never take the page's activity down with it, and its absence
    // makes no claim either way.
    pledgeActivity: query.data ?? [],
    isLoading: query.isLoading,
  };
}
