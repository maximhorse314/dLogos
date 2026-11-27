// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";
import { useAccessToken } from "@/hooks/useAccessToken";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface AdminProfile {
  id: string;
  firstName: string | null;
  lastName: string | null;
  xHandle: string | null;
  imageUrl: string | null;
}

const KEY = "/api/v2/admin/me";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export function useCurrentAdminProfile(): {
  profile: AdminProfile | null;
  isLoading: boolean;
  error: Error | null;
} {
  const { accessToken } = useAccessToken();

  const { data, error, isLoading } = useSWR(
    accessToken ? [KEY, accessToken] : null,
    async ([url, token]: [string, string]) => {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || json.error || `HTTP ${res.status}`);
      }
      return json.data;
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60_000,
      keepPreviousData: true,
    }
  );

  const profile: AdminProfile | null = data
    ? {
        id: data.id,
        firstName: data.first_name ?? null,
        lastName: data.last_name ?? null,
        xHandle: data.x_handle ?? null,
        imageUrl: data.image_url ?? null,
      }
    : null;

  return {
    profile,
    isLoading,
    error: error ?? null,
  };
}
