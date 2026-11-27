// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import useSWR from "swr";

const fetcher = (url: string) => fetch(url).then((r) => r.json());

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface HostProfile {
  handle: string;
  name: string;
  image_url: string | null;
}

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface HostProfileFallback {
  first_name?: string | null;
  name?: string | null;
  image_url?: string | null;
}

interface ProfileSearchResponse {
  data?: Array<{
    first_name?: string | null;
    name?: string | null;
    image_url?: string | null;
  }>;
}

/** Fetch up to two host profiles by X handle (or dLogos URL handles).
 *  Returns one entry per input slot, in input order, with `null` for empty
 *  slots or when the profile lookup returns nothing.
 *
 *  Uses two `useSWR` calls (slot 0 and slot 1) to keep Rules of Hooks happy
 *  without dynamic-length hooks. Callers must pass at most 2 entries.
 *
 *  When `options.fallback` is provided, each non-null fallback is wrapped to
 *  match the API's `{ data: [row] }` shape and passed as `fallbackData` to
 *  the corresponding `useSWR`. SSR-fetched host profiles flow through this
 *  path so the avatar overlay paints fully on first render.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useHostProfiles(
  handles: Array<string | null | undefined>,
  options?: { fallback?: Array<HostProfileFallback | null | undefined> },
): Array<HostProfile | null> {
  if (handles.length > 2) {
    throw new Error("useHostProfiles supports at most 2 handles");
  }

  const slot0 = handles[0] ?? null;
  const slot1 = handles[1] ?? null;

  const fallback0 = options?.fallback?.[0] ?? null;
  const fallback1 = options?.fallback?.[1] ?? null;
  const fallbackData0: ProfileSearchResponse | undefined = fallback0
    ? { data: [fallback0] }
    : undefined;
  const fallbackData1: ProfileSearchResponse | undefined = fallback1
    ? { data: [fallback1] }
    : undefined;

  const { data: data0 } = useSWR(
    slot0 ? `/api/v2/profiles/search?x_handle=${encodeURIComponent(slot0)}` : null,
    fetcher,
    {
      fallbackData: fallbackData0,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    },
  );
  const { data: data1 } = useSWR(
    slot1 ? `/api/v2/profiles/search?x_handle=${encodeURIComponent(slot1)}` : null,
    fetcher,
    {
      fallbackData: fallbackData1,
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
      revalidateIfStale: true,
      keepPreviousData: true,
    },
  );

  const buildEntry = (
    handle: string | null,
    data: ProfileSearchResponse | undefined,
  ): HostProfile | null => {
    if (!handle) return null;
    const first = data?.data?.[0];
    if (!first) return { handle, name: handle.replace(/^@/, ""), image_url: null };
    return {
      handle,
      name: first.first_name ?? first.name ?? handle.replace(/^@/, ""),
      image_url: first.image_url ?? null,
    };
  };

  return [buildEntry(slot0, data0), buildEntry(slot1, data1)];
}
