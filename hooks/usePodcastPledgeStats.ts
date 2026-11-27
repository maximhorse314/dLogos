import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PledgeStats } from "@/interfaces/pledge";
import { fetchJsonEnvelope } from "@/components/pledges/authedFetch";
import { pledgeKeys } from "@/lib/queryKeys";

/**
 * One nomination's pledge total and backer count (D7), on TanStack Query (P5-R1b).
 *
 * `nomineeProfileId` IS THE FORWARD-CANONICAL IDENTIFIER and it is optional here only because the
 * route is another track's to change (S9). The defect it exists for: `pledge-stats.ts` zero-guards an
 * UNRESOLVABLE identifier but not a MISSING one, so with no `x_handle` at all both RPC params go NULL
 * and the function's `ELSE TRUE` returns the whole SHOW's total. Every nominee has a profile id and
 * only some have a handle, so a handle-only call is exactly how an X-less guest's pledge step ends up
 * displaying the show-wide figure as that guest's.
 *
 * Sending both keeps this hook honest the moment the route accepts the profile id, and an extra query
 * param is ignored until then. The query KEY carries both forms for the same reason: a handle-only
 * key would collapse every X-less nominee on a show into one cache entry.
 */
export function usePodcastPledgeStats(
  podcastId?: string,
  xHandle?: string,
  nomineeProfileId?: string
) {
  const params = new URLSearchParams();
  if (xHandle) params.set("x_handle", xHandle);
  if (nomineeProfileId) params.set("nominee_profile_id", nomineeProfileId);
  const qs = params.toString();

  const { data, error, isLoading } = useQuery<PledgeStats>({
    queryKey: pledgeKeys.stats(podcastId ?? "", xHandle ?? null, nomineeProfileId ?? null),
    queryFn: () =>
      fetchJsonEnvelope<PledgeStats>(
        `/api/v2/podcasts/${podcastId}/pledge-stats${qs ? `?${qs}` : ""}`
      ),
    enabled: Boolean(podcastId),
    /*
     * F11. The key carries the nominee identity, so it changes whenever the surface moves between
     * pairings. `keepPreviousData` is opt-in in TanStack (unlike SWR, where it was one of the four
     * options this conversion dropped), and without it the total drops to $0 mid-flow — which reads as a
     * nomination with no backers rather than as a read in flight.
     */
    placeholderData: keepPreviousData,
  });

  return {
    /**
     * Zeroes while the read is in flight, which is what the surface rendered before too. It is safe
     * here in a way it would not be for a deadline: a total that reads $0 for a moment and then
     * resolves understates, where a synthesized date asserts a fact nobody agreed to.
     */
    stats: data ?? { total_amount_cents: 0, pledge_count: 0, unique_backers: 0 },
    error,
    isLoading,
  };
}
