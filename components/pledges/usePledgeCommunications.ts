import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchAuthedJson, useOptionalAccessToken } from "./authedFetch";
import { pledgeKeys } from "@/lib/queryKeys";

/** The backer's own receipt list for one pledge (D10). */
export interface PledgeCommunication {
  id: string;
  kind: string;
  subject: string;
  status: string;
  attempts: number;
  created_at: string;
  accepted_at: string | null;
  /** No `last_error`: the route does not return it. See its column allow-list. */
  suppression_reason: string | null;
}

/**
 * Pass `null` to hold the request (the dialog is closed, or nothing is selected).
 *
 * P4 declared this an explicit deviation from CLAUDE.md's no-new-SWR rule (now §7), on the grounds that it
 * joined `PledgesDashboard`'s existing SWR layer rather than mounting a lone TanStack island inside
 * it, and that the whole dashboard would convert together in P5. This is that conversion, so the
 * deviation is closed rather than carried. Three of the four anti-stale options went with it, because
 * they are TanStack defaults; the fourth, `keepPreviousData`, is opt-in as `placeholderData` and is
 * passed below, because this key carries the pledge id and the receipt list would otherwise blank each
 * time a fan opens the dialog on a different pledge (F11).
 */
export function usePledgeCommunications(pledgeId: string | null) {
  const accessToken = useOptionalAccessToken();
  const enabled = Boolean(accessToken) && Boolean(pledgeId);

  const { data, error, isLoading } = useQuery<{ communications: PledgeCommunication[] }>({
    queryKey: pledgeKeys.communications(pledgeId ?? "", accessToken ?? ""),
    queryFn: () =>
      fetchAuthedJson<{ communications: PledgeCommunication[] }>([
        `/api/v2/pledges/${pledgeId}/communications`,
        accessToken!,
      ]),
    enabled,
    placeholderData: keepPreviousData,
  });

  return {
    communications: data?.communications ?? [],
    /**
     * True only while a request is genuinely in flight. A disabled query reports `isLoading` false in
     * TanStack as it did in SWR with a null key, so a closed dialog does not report itself as loading
     * forever; the `enabled` guard is kept in the expression anyway so that stays true if the
     * library's meaning of `isLoading` ever shifts.
     */
    isLoading: enabled && isLoading,
    error,
    /**
     * Distinguishes "we have not asked yet" from "we asked and there are none". The list's fourth
     * state depends on this: silence on a receipt list reads as "there are none", which is the one
     * thing that surface must never imply by accident.
     */
    hasLoaded: Boolean(data),
  };
}
