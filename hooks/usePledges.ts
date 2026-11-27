// DEPRECATED (architecture v2, 2026-10-14): the pledge engine's client hooks over its HTTP routes; App Router code reads and writes pledges through Server Actions over services/pledges (CLAUDE.md §3 rules 4 and 8). Pages, admin and prototype callers only. Do not use from app/. See docs/features/api/route-ledger.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  deleteAuthedJson,
  fetchAuthedJson,
  fetchJsonEnvelope,
  postAuthedJson,
  putAuthedJson,
  type AuthedKey,
} from "@/lib/pledges/authedFetch";
import { useOptionalAccessToken } from "@/hooks/useOptionalAccessToken";
import { adminPledgeKeys, pledgeKeys } from "@/lib/queryKeys";
// Imported, never edited: `lib/pledging/localPledge.ts` is Track B's module.
import { clearLocalPledge } from "@/lib/pledging/localPledge";
import { resolvePledgeOutcome } from "@/lib/pledges/pledgeOutcome";
import type {
  AdminReleaseQueueItem,
  DisbursementQueues,
  OrganizationImageSlot,
  OrganizationSuggestion,
  PledgeContract,
  PledgeEvent,
  PledgeTransaction,
  VerifiedOrganization,
  BeneficiaryChosenBy,
} from "@/interfaces/pledge";

/**
 * THE PLEDGE DATA LAYER, ON TANSTACK QUERY (P5-R1b).
 *
 * Ten option-less `useSWR` call sites lived here. Option-less mattered: the old CLAUDE.md required the four
 * anti-stale options on every remaining SWR site, and none of these carried them, so the admin queues
 * and the fan's own list could serve a stale answer after a focus change.
 *
 * THREE of SWR's four anti-stale options are TanStack DEFAULTS
 * (`refetchOnMount`, `refetchOnWindowFocus`, `refetchOnReconnect`, all true, with `staleTime: 0`), which
 * is why no options object restates them. The FOURTH is not a default: SWR's `keepPreviousData` is
 * TanStack's `placeholderData: keepPreviousData`, and it is opt-in — so it is passed explicitly on every
 * query whose KEY can change while the surface stays mounted (F11). Without it those panes blank on a
 * selection change and again on a token rotation, because a new key has no data yet.
 *
 * MUTATIONS ARE NOT OPTIMISTIC, and that is a deliberate departure from CLAUDE.md §7's
 * optimistic-first default. Every write here is money-shaped: revoking a pledge can be REFUSED by
 * the server (`revoke_pledge` answers `charge_in_flight` by recording the request and declining the
 * terminal transition), and an admin charge or refund has an outcome no client can predict. An
 * optimistic "Revoked" badge would tell a fan their card is safe before the server agreed, and
 * rolling it back afterwards means the surface said something false in between. So each mutation
 * writes the server's CANONICAL returned row into the cache and invalidates — which the old CLAUDE.md
 * explicitly permitted ("or `setQueryData` when the server returns the canonical row"). The optimistic
 * default is for cheap reversible UI, not for money.
 *
 * THE ACCESS TOKEN IS IN EVERY AUTHED KEY, carried over from the SWR keys. See
 * `lib/queryKeys.ts`'s pledge section for why it is a cache dimension and not a fetch detail.
 */

/**
 * The fields the admin editor may write, mirroring the PATCH route's strict schema.
 *
 * NARROWER THAN THE ROW ON PURPOSE. This was `Partial<Omit<VerifiedOrganization, "id" |
 * "total_raised_cents">>`, which typed `name` and `ein` as writable — they are the legal identity
 * (the import dedupes on one, remittance reconciles on the other, and every consent snapshot
 * froze the first), and the route now answers a request carrying either with a 400. A caller
 * should learn that from the compiler rather than from a failed save.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export type VerifiedOrganizationAdminUpdate = Partial<
  Pick<
    VerifiedOrganization,
    | "display_name"
    | "display_description"
    | "long_description"
    | "website_url"
    | "social_links"
    | "cause_category"
    | "is_active"
    | "is_501c3_verified"
  >
>;

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useVerifiedOrganizations(options?: { admin?: boolean }) {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const isAdmin = Boolean(options?.admin);

  /**
   * ONE QUERY, NOT TWO. The SWR version mounted both a public and an admin hook and returned
   * whichever matched, so the unused one still held a key and a cache entry. Here the key and the
   * URL are chosen together, which also means `mutate` can only ever invalidate the list actually
   * being displayed.
   */
  const queryKey = isAdmin
    ? adminPledgeKeys.organizations(accessToken ?? "")
    : pledgeKeys.organizations();
  const url = isAdmin
    ? "/api/v2/admin/pledges/organizations"
    : "/api/v2/pledges/organizations";

  const query = useQuery<VerifiedOrganization[]>({
    queryKey,
    queryFn: () =>
      isAdmin
        ? fetchAuthedJson<VerifiedOrganization[]>([url, accessToken!] as AuthedKey)
        : fetchJsonEnvelope<VerifiedOrganization[]>(url),
    enabled: isAdmin ? Boolean(accessToken) : true,
  });

  const updateOrganization = useCallback(
    async (
      organizationId: string,
      updates: VerifiedOrganizationAdminUpdate
    ) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const updated = await fetchJsonEnvelope<VerifiedOrganization>(
        `/api/v2/admin/pledges/organizations/${organizationId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(updates),
        }
      );

      // The server returned the canonical row, so it is written straight in rather than refetched.
      queryClient.setQueryData<VerifiedOrganization[]>(queryKey, (current) =>
        (current ?? []).map((organization) =>
          organization.id === organizationId ? updated : organization
        )
      );

      return updated;
    },
    [accessToken, queryClient, queryKey]
  );

  /**
   * The admin-curated image write. Either `{ image_url }` (a URL the admin pasted) or a base64
   * upload, and the route decides which — see its own comment for why a curated value is
   * permanent against every.org enrichment.
   *
   * `slot` picks the column: the organization's mark, or the cause photograph behind it. It
   * DEFAULTS to "logo" so the shape a caller used before the backdrop existed still means what it
   * meant, and it travels as a body field because that is what the route reads.
   */
  const setOrganizationImage = useCallback(
    async (
      organizationId: string,
      payload:
        | { image_url: string }
        | { filename: string; data: string; content_type: string },
      slot: OrganizationImageSlot = "logo"
    ) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const updated = await postAuthedJson<VerifiedOrganization>(
        `/api/v2/admin/pledges/organizations/${organizationId}/image`,
        accessToken,
        { ...payload, slot }
      );

      // The canonical row goes straight in so the row's thumbnail swaps without a round trip,
      // and the list is still invalidated: `total_raised_cents` and friends move independently.
      queryClient.setQueryData<VerifiedOrganization[]>(queryKey, (current) =>
        (current ?? []).map((organization) =>
          organization.id === organizationId ? updated : organization
        )
      );
      await queryClient.invalidateQueries({ queryKey });

      return updated;
    },
    [accessToken, queryClient, queryKey]
  );

  const importFromEveryOrg = useCallback(
    async (payload: { slug?: string; ein?: string; id?: string; cause_category?: string | null }) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const imported = await postAuthedJson<VerifiedOrganization>(
        "/api/v2/admin/pledges/organizations/import",
        accessToken,
        payload
      );

      // An import can create OR resolve to an existing row, so the list is refetched rather than
      // appended to: appending would double a row the directory already had.
      await queryClient.invalidateQueries({ queryKey });
      return imported;
    },
    [accessToken, queryClient, queryKey]
  );

  return {
    organizations: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    updateOrganization,
    setOrganizationImage,
    importFromEveryOrg,
    mutate: useCallback(
      () => queryClient.invalidateQueries({ queryKey }),
      [queryClient, queryKey]
    ),
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export interface EveryOrgSearchResult {
  name: string;
  ein: string;
  description: string;
  logoUrl: string | null;
  profileUrl: string;
  websiteUrl: string | null;
  matchedTerms?: string[];
}

/**
 * Admin-only every.org nonprofit search. Debounces queries so each keystroke does not fire a
 * request, and returns a clean `{ results, isLoading, error }` shape for the admin panel.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export function useAdminEveryOrgSearch(query: string, debounceMs = 350) {
  const accessToken = useOptionalAccessToken();
  const [debouncedQuery, setDebouncedQuery] = useState(query);

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedQuery(query), debounceMs);
    return () => clearTimeout(handle);
  }, [query, debounceMs]);

  const term = debouncedQuery.trim();

  const { data, error, isLoading } = useQuery<{ results: EveryOrgSearchResult[] }>({
    queryKey: adminPledgeKeys.everyOrgSearch(term, accessToken ?? ""),
    queryFn: () =>
      fetchAuthedJson<{ results: EveryOrgSearchResult[] }>([
        `/api/v2/admin/pledges/organizations/search?q=${encodeURIComponent(term)}`,
        accessToken!,
      ] as AuthedKey),
    enabled: Boolean(term) && Boolean(accessToken),
  });

  return {
    results: data?.results ?? [],
    isLoading,
    error,
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useUserPledges() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => pledgeKeys.mine(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<PledgeContract[]>({
    queryKey,
    queryFn: () => fetchAuthedJson<PledgeContract[]>(["/api/v2/pledges", accessToken!]),
    enabled: Boolean(accessToken),
    // The token is part of the key, so a rotation mints a new one. Without this the whole list blanks
    // and the dashboard falls back to its empty state, which SAYS the fan has no pledges (F11).
    placeholderData: keepPreviousData,
  });

  const mutate = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey]
  );

  /**
   * REVOKING IS NOT OPTIMISTIC. `revoke_pledge` can refuse: with a charge in flight it records the
   * request in `revocation_requested_at` and declines the terminal transition, so the row a fan gets
   * back may still be active. Showing "Revoked" first and correcting afterwards would state the one
   * thing they came here to be sure of, wrongly, for as long as the request takes.
   */
  const revoke = useMutation<PledgeContract, Error, string>({
    mutationFn: (pledgeId: string) => {
      if (!accessToken) throw new Error("Authentication required");
      return postAuthedJson<PledgeContract>(
        `/api/v2/pledges/${pledgeId}/cancel-later`,
        accessToken
      );
    },
    onSuccess: (updated) => {
      /**
       * THE MIRROR IS DROPPED HERE, and only when the revocation actually LANDED.
       *
       * `clearLocalPledge` shipped with no production caller, so a fan who revoked kept reading "You
       * pledged $X" on the nomination page until the 15-minute TTL expired. The TTL is the backstop, not
       * the mechanism — the module's own docblock says so.
       *
       * IT IS GATED ON THE RETURNED ROW rather than on the call succeeding, because those are different
       * things: `revoke_pledge` answers a charge in flight by RECORDING the request in
       * `revocation_requested_at` and declining the terminal transition, so a 200 can come back with the
       * pledge still `(confirmed, active)` and still chargeable. Clearing the mirror there would remove
       * the banner from a pledge that may yet be charged, which is the same class of lie in the other
       * direction. `resolvePledgeOutcome` is the one definition of "revoked" for THIS gate. (Not the
       * badge's: the dashboard badge reads `getDisplayStatus`, which diverges from
       * `resolvePledgeOutcome` on the legacy send-now shape, so the two can legitimately disagree there.)
       *
       * THIS HOOK, NOT THE COMPONENT: `cancelLaterCharge` is what every revoke control calls, so a second
       * caller inherits the clear rather than having to remember it.
       */
      if (
        resolvePledgeOutcome({
          status: updated.status,
          conditionalStatus: updated.conditional_status,
          reaffirmationRequiredAt: updated.reaffirmation_required_at,
        }).kind === "revoked"
      ) {
        clearLocalPledge(updated.podcast_id, updated.nominee_profile_id);
      }

      queryClient.setQueryData<PledgeContract[]>(queryKey, (current) =>
        (current ?? []).map((pledge) => (pledge.id === updated.id ? updated : pledge))
      );
      // The detail pane reads its own query, so the canonical row has to reach that entry too or
      // the list and the panel disagree about the pledge the fan is looking at.
      queryClient.setQueryData<{
        pledge: PledgeContract;
        transactions: PledgeTransaction[];
        events: PledgeEvent[];
      }>(pledgeKeys.detail(updated.id, accessToken ?? ""), (current) =>
        current ? { ...current, pledge: updated } : current
      );
    },
    onSettled: (_data, _error, pledgeId) => {
      // Reconciled regardless of outcome: a refusal still writes an event row, and the timeline is
      // part of what a fan checks after asking.
      void queryClient.invalidateQueries({
        queryKey: pledgeKeys.detail(pledgeId, accessToken ?? ""),
      });
    },
  });

  const cancelLaterCharge = useCallback(
    async (pledgeId: string) => revoke.mutateAsync(pledgeId),
    [revoke]
  );

  return {
    pledges: data ?? [],
    error,
    isLoading,
    cancelLaterCharge,
    mutate,
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useUserPledgeDetail(pledgeId: string | null) {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => pledgeKeys.detail(pledgeId ?? "", accessToken ?? ""),
    [pledgeId, accessToken]
  );

  const { data, error, isLoading } = useQuery<{
    pledge: PledgeContract;
    transactions: PledgeTransaction[];
    events: PledgeEvent[];
  }>({
    queryKey,
    queryFn: () =>
      fetchAuthedJson<{
        pledge: PledgeContract;
        transactions: PledgeTransaction[];
        events: PledgeEvent[];
      }>([`/api/v2/pledges/${pledgeId}`, accessToken!]),
    enabled: Boolean(accessToken) && Boolean(pledgeId),
    /*
     * F11. THE KEY CHANGES EVERY TIME A FAN SELECTS A DIFFERENT PLEDGE, and without this the detail pane
     * unmounts its whole body for the duration of the fetch — including the renewal panel and the
     * amounts — then reappears. SWR's `keepPreviousData` covered this; TanStack's equivalent is opt-in.
     */
    placeholderData: keepPreviousData,
  });

  return {
    pledge: data?.pledge ?? null,
    transactions: data?.transactions ?? [],
    events: data?.events ?? [],
    error,
    isLoading,
    mutate: useCallback(
      () => queryClient.invalidateQueries({ queryKey }),
      [queryClient, queryKey]
    ),
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useAdminOrganizationSuggestions() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => adminPledgeKeys.suggestions(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<OrganizationSuggestion[]>({
    queryKey,
    queryFn: () =>
      fetchAuthedJson<OrganizationSuggestion[]>([
        "/api/v2/admin/pledges/suggestions",
        accessToken!,
      ]),
    enabled: Boolean(accessToken),
  });

  const reviewSuggestion = useCallback(
    async (suggestionId: string, status: "approved" | "rejected") => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const updated = await postAuthedJson<OrganizationSuggestion>(
        `/api/v2/admin/pledges/suggestions/${suggestionId}/review`,
        accessToken,
        { status }
      );

      queryClient.setQueryData<OrganizationSuggestion[]>(queryKey, (current) =>
        (current ?? []).map((suggestion) =>
          suggestion.id === suggestionId ? updated : suggestion
        )
      );

      return updated;
    },
    [accessToken, queryClient, queryKey]
  );

  return {
    suggestions: data ?? [],
    error,
    isLoading,
    reviewSuggestion,
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function usePledgeAdminQueue() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => adminPledgeKeys.queue(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<AdminReleaseQueueItem[]>({
    queryKey,
    queryFn: () =>
      fetchAuthedJson<AdminReleaseQueueItem[]>(["/api/v2/admin/pledges/queue", accessToken!]),
    enabled: Boolean(accessToken),
  });

  const mutate = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey]
  );

  /**
   * EPISODE CONFIRMATION, and the rename is a change of MEANING, not of spelling.
   *
   * `verify-release` wrote `scheduled_for_charge` onto every matching pledge, and that write WAS
   * the record that an episode existed. `confirm-episode` writes a row in
   * `nomination_episode_confirmations` instead, and the staging marker is DERIVED from that fact
   * by an idempotent function, so the charge claim can require the fact and never the marker. The
   * admin queue keeps working unchanged because `fetchReleaseQueue` still reads the marker.
   *
   * THE PATH LIVES IN THIS HOOK, not in the component that calls it, which is the declared A/B/C
   * seam: another track deleted `verify-release.ts`, so until this moved, the admin action pointed
   * at a route that no longer exists and would have failed with a 404 reading like an auth problem.
   */
  const confirmEpisode = useCallback(
    async (nominationKey: string, episodeUrl: string) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{ confirmation_id?: string; staged_count?: number }>(
        `/api/v2/admin/pledges/nominations/${encodeURIComponent(nominationKey)}/confirm-episode`,
        accessToken,
        { episode_url: episodeUrl }
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  /**
   * ADMIN CLOSE (D9, R1). Revokes every open pledge on the nomination and emails each backer.
   *
   * The REASON IS REQUIRED by the route (5 to 500 characters) because it reaches the fan verbatim
   * in the mandatory closure email, so a blank one would send a document that explains nothing.
   * That is why it is an argument here rather than something the hook could default.
   */
  const closePledging = useCallback(
    async (nominationKey: string, reason: string) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{
        nomination_key: string;
        closed_count: number;
        results: Array<Record<string, unknown>>;
      }>(
        `/api/v2/admin/pledges/nominations/${encodeURIComponent(nominationKey)}/close`,
        accessToken,
        { reason }
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  /**
   * ADMIN RE-OPEN, the inverse of the close above and the last step of the beneficiary
   * correction path (close -> re-assign -> re-open).
   *
   * The REASON IS OPTIONAL here, unlike close's: a closure reason is emailed to every backer
   * verbatim, while a reopen reason is only read by whoever audits the closure row later, so
   * requiring one would produce filler rather than information.
   *
   * It does NOT un-revoke anything. The pledges canceled by the close stay canceled — their
   * backers were emailed that it was over — and re-opening only lets NEW pledges land.
   */
  const reopenPledging = useCallback(
    async (nominationKey: string, reason?: string | null) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{
        nomination_key: string;
        closure: "reopened" | "already_open";
        closure_id: string | null;
        pledge_saving_enabled?: boolean;
      }>(
        `/api/v2/admin/pledges/nominations/${encodeURIComponent(nominationKey)}/reopen`,
        accessToken,
        { reason: reason?.trim() || null }
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  const chargeQueue = useCallback(
    async (nominationKey: string) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{ results: Array<Record<string, unknown>> }>(
        `/api/v2/admin/pledges/nominations/${encodeURIComponent(nominationKey)}/charge-later`,
        accessToken
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  const refundPledge = useCallback(
    async (pledgeId: string, reason: string) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{ refunds: Array<Record<string, unknown>> }>(
        `/api/v2/admin/pledges/${pledgeId}/refund`,
        accessToken,
        { reason }
      );

      await mutate();
      // A refund changes a contract the admin list also renders, so that entry is reconciled too.
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return result;
    },
    [accessToken, mutate, queryClient]
  );

  return {
    queue: data ?? [],
    error,
    isLoading,
    confirmEpisode,
    closePledging,
    reopenPledging,
    chargeQueue,
    refundPledge,
    mutate,
  };
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useAdminPledges() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => adminPledgeKeys.list(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<PledgeContract[]>({
    queryKey,
    queryFn: () => fetchAuthedJson<PledgeContract[]>(["/api/v2/admin/pledges", accessToken!]),
    enabled: Boolean(accessToken),
  });

  return {
    pledges: data ?? [],
    error,
    isLoading,
    mutate: useCallback(
      () => queryClient.invalidateQueries({ queryKey }),
      [queryClient, queryKey]
    ),
  };
}

/**
 * Admin hook for the disbursement queue — send-now + send-later pending.
 * Exposes mutations to mark each portion as disbursed per batch.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export function useAdminDisbursementsQueue() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => adminPledgeKeys.disbursements(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<DisbursementQueues>({
    queryKey,
    queryFn: () =>
      fetchAuthedJson<DisbursementQueues>(["/api/v2/admin/pledges/disbursements", accessToken!]),
    enabled: Boolean(accessToken),
  });

  const mutate = useCallback(
    () => queryClient.invalidateQueries({ queryKey }),
    [queryClient, queryKey]
  );

  const markSendNowDisbursed = useCallback(
    async (payload: { organization_id: string; reference: string }) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{ updated_count: number; pledge_ids: string[] }>(
        "/api/v2/admin/pledges/disbursements/send-now",
        accessToken,
        payload
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  const markSendLaterDisbursed = useCallback(
    async (payload: { organization_id: string; nomination_key: string; reference: string }) => {
      if (!accessToken) {
        throw new Error("Authentication required");
      }

      const result = await postAuthedJson<{ updated_count: number; pledge_ids: string[] }>(
        "/api/v2/admin/pledges/disbursements/send-later",
        accessToken,
        payload
      );

      await mutate();
      return result;
    },
    [accessToken, mutate]
  );

  return {
    queues: data ?? { send_now: [], send_later: [] },
    isLoading,
    error,
    markSendNowDisbursed,
    markSendLaterDisbursed,
    mutate,
  };
}

/**
 * One nomination's (or one show's) beneficiary assignment, as the admin list route
 * returns it (P6a U9).
 *
 * `organization_eligible` is REPORTED BY THE ROUTE rather than derived here, and it
 * is the field that makes this pane worth having: the fan-facing resolver refuses an
 * assignment whose organization is not active AND 501c3-verified, and it answers a
 * fan with the same "not accepting pledges yet" it uses for a nomination that has no
 * assignment at all. Without this flag an operator sees a perfectly good-looking row
 * and no reason why pledging is off on that page.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export interface AdminBeneficiaryAssignment {
  id: string;
  podcast_id: string;
  /** `null` = the SHOW-LEVEL default every nomination on the podcast falls back to. */
  nominee_profile_id: string | null;
  organization_id: string;
  organization_name_snapshot: string | null;
  organization_ein_snapshot: string | null;
  set_by: string | null;
  set_by_role: string | null;
  /** 1-3. Absent on a database without 20261008100000, which means 1. */
  position?: number | null;
  chosen_by?: BeneficiaryChosenBy | null;
  created_at: string;
  updated_at: string | null;
  organization_eligible: boolean;
  /**
   * WILL THE DATABASE REFUSE TO MOVE THIS ASSIGNMENT RIGHT NOW? Computed server-side
   * from the trigger's own predicate AND the non-production override, so a client
   * never re-derives it from whatever pledge rows it happens to hold. The route's 409
   * remains the backstop — this decides what the UI SAYS, not what the database does.
   */
  freeze_active: boolean;
  /**
   * How many pledges FREEZE this assignment — live, or ever charged. Context, not
   * enforcement, and `null` when the server could not ask the database.
   */
  committed_pledge_count: number | null;
  /**
   * An admin closed pledging for this nomination, so new pledges are refused until it is
   * re-opened. Inherits a show-wide closure, exactly as the draft chokepoint does.
   */
  pledging_closed: boolean;
}

/**
 * The whole GET answer: the rows, plus the one freeze fact both panes render.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export interface AdminBeneficiariesResponse {
  assignments: AdminBeneficiaryAssignment[];
  /** Non-production only, and off unless an admin turned it on. */
  freeze_override_active: boolean;
  environment: string;
  /** Scoped answer for a single nomination; `null` unless the request named one. */
  freeze_active: boolean | null;
  /** Every `freeze_active` above is a fail-safe `true` rather than a measurement. */
  freeze_report_degraded?: boolean;
  /** Scoped closure answer; `null` unless the request named a single nomination. */
  pledging_closed?: boolean | null;
  /** The scoped podcast's `page_config.pledge_enabled`; `null` unscoped or unread. */
  pledge_enabled?: boolean | null;
}

/**
 * Beneficiary assignments, read and written (P6a U9, D4).
 *
 * The routes already existed from P5; what did not exist was any way to reach them
 * without curl, which is why episode confirmation could be done from the admin page
 * and choosing where the money goes could not.
 *
 * TWO THINGS THE CALLER MUST NOT RE-IMPLEMENT.
 *
 * 1. FREEZING IS THE DATABASE'S CALL, NOT THE UI'S. `20260812100202` raises `PLD02`
 *    when an assignment is named by a pledge that already exists, and the route turns
 *    that into a refusal with a user-facing message. So this hook never predicts
 *    frozen-ness from the pledge list -- it renders the route's `freeze_active` and
 *    reports what the server said on write. A UI that greys out a control on its own
 *    guess will eventually disagree with the constraint, and the disagreement always
 *    favours the guess. It got worse than that with the non-production override: a
 *    client-side guess cannot see it at all, so flipping the toggle would unlock the
 *    trigger and leave every control disabled.
 * 2. The `set_by` discriminator is the SERVER's (D4: admin today, podcaster later).
 *    Nothing here sends it.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export function useAdminBeneficiaries(
  podcastId?: string | null,
  nomineeProfileId?: string | null,
  /**
   * `enabled: false` for a surface that mounts for everyone and only sometimes has an
   * admin looking at it. A signed-in FAN holds an access token, so gating on the token
   * alone would fire an admin request on every nomination page and answer it with a 403.
   */
  options?: { enabled?: boolean }
) {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const scopedPodcastId = podcastId?.trim() ? podcastId.trim() : null;
  // Only meaningful with a podcast: the assignment is keyed on the PAIR, and a
  // nominee filter without one would scope nothing while looking like it did.
  const scopedNomineeId =
    scopedPodcastId && nomineeProfileId?.trim() ? nomineeProfileId.trim() : null;
  const queryKey = useMemo(
    () => adminPledgeKeys.beneficiaries(scopedPodcastId, accessToken ?? "", scopedNomineeId),
    [scopedPodcastId, scopedNomineeId, accessToken]
  );

  const { data, error, isLoading } = useQuery<AdminBeneficiariesResponse>({
    queryKey,
    queryFn: () => {
      const params = new URLSearchParams();
      if (scopedPodcastId) params.set("podcast_id", scopedPodcastId);
      if (scopedNomineeId) params.set("nominee_profile_id", scopedNomineeId);
      const query = params.toString();
      return fetchAuthedJson<AdminBeneficiariesResponse>([
        query
          ? `/api/v2/admin/pledges/beneficiaries?${query}`
          : "/api/v2/admin/pledges/beneficiaries",
        accessToken!,
      ]);
    },
    enabled: Boolean(accessToken) && (options?.enabled ?? true),
    // The key changes when an operator applies a podcast filter. Keep the current
    // rows in place until the scoped answer arrives instead of blanking the pane.
    placeholderData: keepPreviousData,
  });

  const assign = useCallback(
    async (payload: {
      podcast_id: string;
      nominee_profile_id?: string | null;
      organization_id: string;
      /** 1-3; the route defaults to 1. */
      position?: number;
      chosen_by?: BeneficiaryChosenBy | null;
    }) => {
      if (!accessToken) throw new Error("Authentication required");
      const result = await postAuthedJson<{
        // POST returns the assignment row itself. `organization_eligible` and the two
        // freeze fields are the list route's computed columns and arrive on the
        // invalidated re-read below.
        assignment: Omit<
          AdminBeneficiaryAssignment,
          "organization_eligible" | "freeze_active" | "committed_pledge_count" | "pledging_closed"
        >;
        created: boolean;
      }>("/api/v2/admin/pledges/beneficiaries", accessToken, payload);
      // Refetched rather than written in: the route may have UPDATED an existing row
      // or INSERTED a new one, and it also recomputes `organization_eligible` from the
      // organization's current flags. Patching the cache by hand would have to model
      // both branches and would go stale the moment an org is deactivated.
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return result;
    },
    [accessToken, queryClient]
  );

  const remove = useCallback(
    async (assignmentId: string) => {
      if (!accessToken) throw new Error("Authentication required");
      const result = await deleteAuthedJson<{ removed: string }>(
        "/api/v2/admin/pledges/beneficiaries",
        accessToken,
        { id: assignmentId }
      );
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return result;
    },
    [accessToken, queryClient]
  );

  return {
    assignments: data?.assignments ?? [],
    /** True only in a non-production database whose override row an admin turned on. */
    freezeOverrideActive: data?.freeze_override_active ?? false,
    environment: data?.environment ?? null,
    /**
     * The scoped answer, present only when the hook was given BOTH ids. `null` means
     * "not asked" and callers must not read it as "not frozen" — the two are different
     * facts and only one of them is safe to act on.
     */
    freezeActive: data?.freeze_active ?? null,
    isLoading,
    error,
    assign,
    remove,
    mutate: useCallback(
      () => queryClient.invalidateQueries({ queryKey }),
      [queryClient, queryKey]
    ),
  };
}

/**
 * THE ADMIN PLEDGE SETTINGS ROW (P6b).
 *
 * One switch today: the non-production override for D9's beneficiary freeze. The
 * route refuses to write it when `environment` is production, and `available` is
 * what lets the pane say so rather than offering a control that cannot work.
 * @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only.
 */
export interface AdminPledgeSettings {
  environment: string;
  beneficiary_freeze_override: boolean;
  beneficiary_freeze_override_available: boolean;
  /** The GLOBAL DEFAULT recipient's id, or `null` when none is configured. */
  default_organization_id: string | null;
  /**
   * Read back from `verified_organizations`, so a pane can name the default AND say
   * when the configured id no longer qualifies. `null` with a non-null id means the
   * row points at an organization that does not exist; the resolver ignores it, which
   * is fail-safe and completely silent without this.
   */
  default_organization: {
    id: string;
    name: string;
    ein: string | null;
    eligible: boolean;
  } | null;
  /** `pledge_saving_enabled`, as the write chokepoints read it (fail-closed). */
  pledge_saving_enabled: boolean;
  /** `pledge_charging_enabled`. Reported only: no admin control writes it. */
  pledge_charging_enabled: boolean;
  /** `pledge_enabled_by_default`: a show with no pledging switch of its own takes pledges. */
  pledge_enabled_by_default: boolean;
}

/** @deprecated The pledge engine's client hooks (architecture v2): App Router code uses the Server Actions over services/pledges. Pages, admin and prototype callers only. */
export function useAdminPledgeSettings() {
  const accessToken = useOptionalAccessToken();
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => adminPledgeKeys.settings(accessToken ?? ""), [accessToken]);

  const { data, error, isLoading } = useQuery<AdminPledgeSettings>({
    queryKey,
    queryFn: () =>
      fetchAuthedJson<AdminPledgeSettings>(["/api/v2/admin/pledges/settings", accessToken!]),
    enabled: Boolean(accessToken),
  });

  const setBeneficiaryFreezeOverride = useCallback(
    async (enabled: boolean) => {
      if (!accessToken) throw new Error("Authentication required");
      const updated = await putAuthedJson<AdminPledgeSettings>(
        "/api/v2/admin/pledges/settings",
        accessToken,
        { beneficiary_freeze_override: enabled }
      );
      // EVERY admin pledge query, not just this one: the beneficiary reads carry
      // `freeze_active`, which this write changes the meaning of. Invalidating only the
      // settings entry would flip the switch and leave the panes locked.
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return updated;
    },
    [accessToken, queryClient]
  );

  const setDefaultOrganization = useCallback(
    async (organizationId: string | null) => {
      if (!accessToken) throw new Error("Authentication required");
      const updated = await putAuthedJson<AdminPledgeSettings>(
        "/api/v2/admin/pledges/settings",
        accessToken,
        // Only this key. The route leaves an absent field alone, so setting the
        // default can never move the freeze override as a side effect.
        { default_organization_id: organizationId }
      );
      // Every admin pledge query: which organization a nomination resolves to changes
      // for every row that has no assignment of its own, and the beneficiary reads are
      // where an operator would look to check.
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return updated;
    },
    [accessToken, queryClient]
  );

  const setSavingEnabled = useCallback(
    async (enabled: boolean) => {
      if (!accessToken) throw new Error("Authentication required");
      const updated = await putAuthedJson<AdminPledgeSettings>(
        "/api/v2/admin/pledges/settings",
        accessToken,
        // Only this key: pausing pledging must not move the default or the freeze.
        { saving_enabled: enabled }
      );
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return updated;
    },
    [accessToken, queryClient]
  );

  const setEnabledByDefault = useCallback(
    async (enabled: boolean) => {
      if (!accessToken) throw new Error("Authentication required");
      const updated = await putAuthedJson<AdminPledgeSettings>(
        "/api/v2/admin/pledges/settings",
        accessToken,
        // Only this key: the default must not move saving, the default cause or the freeze.
        { enabled_by_default: enabled }
      );
      // Every admin pledge query: which shows take pledges changes for every show
      // without a switch of its own (the switches list and the causes notices read it).
      await queryClient.invalidateQueries({ queryKey: adminPledgeKeys.all });
      return updated;
    },
    [accessToken, queryClient]
  );

  return {
    settings: data ?? null,
    isLoading,
    error,
    setBeneficiaryFreezeOverride,
    setDefaultOrganization,
    setSavingEnabled,
    setEnabledByDefault,
  };
}
