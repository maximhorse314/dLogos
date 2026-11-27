// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery } from "@tanstack/react-query";
import { guestPageKeys } from "@/lib/queryKeys";
import type { PublicInviter } from "@/services/votes";

type InviterData = { inviter: PublicInviter | null };

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export type NominationInviter = NonNullable<InviterData["inviter"]>;

async function fetchInviter(podcastId: string, nomineeKey: string, code: string): Promise<NominationInviter | null> {
  const url = `/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(nomineeKey)}/inviter?code=${encodeURIComponent(code)}`;
  const res = await fetch(url);
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.error || `Inviter request failed (${res.status})`);
  }
  return (json.data as InviterData | undefined)?.inviter ?? null;
}

/**
 * The public first name and photo behind a ?ref= invite code, for the nomination page's welcome
 * modal ("Maya invited you"). Null for an unknown or private code, and a failed read also
 * leaves it null: the modal falls back to its standard headline, never an error.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useNominationInviter(
  podcastId: string | null | undefined,
  nomineeKey: string | null | undefined,
  code: string | null | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: guestPageKeys.inviter(podcastId ?? "", nomineeKey ?? "", code ?? ""),
    queryFn: () => fetchInviter(podcastId as string, nomineeKey as string, code as string),
    enabled: enabled && !!podcastId && !!nomineeKey && !!code,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 0,
  });
}
