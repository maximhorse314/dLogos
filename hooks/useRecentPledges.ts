import { useQuery } from "@tanstack/react-query";
import { RecentPledgesResponse } from "@/interfaces/pledge";
import { fetchJsonEnvelope } from "@/components/pledges/authedFetch";
import { pledgeKeys } from "@/lib/queryKeys";

/**
 * The recent-pledges rotator's data, on TanStack Query (P5-R1b).
 *
 * TWO THINGS ABOUT THE ROUTE BEHIND IT, both another track's to fix (S9), both worth knowing before
 * mounting this anywhere new. It is GLOBAL rather than nomination-scoped, so inside a
 * nomination-scoped flow it names people who backed something else. And it filters with an inline
 * `.eq("status", "confirmed")` instead of calling `pledge_on_leaderboard`, so it can name a backer
 * whose charge FAILED — which that predicate's own comment forbids, on the ground that a total is a
 * statement about money while a list of names is a statement about people.
 */
export function useRecentPledges(limit: number = 10) {
  const { data, error, isLoading } = useQuery<RecentPledgesResponse>({
    queryKey: pledgeKeys.recent(limit),
    queryFn: () => fetchJsonEnvelope<RecentPledgesResponse>(`/api/v2/recent-pledges?limit=${limit}`),
  });

  return {
    pledges: data?.pledges ?? [],
    totals: data?.totals ?? { total_fans: 0, total_amount_cents: 0, total_pledges: 0 },
    error,
    isLoading,
  };
}
