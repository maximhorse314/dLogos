import { useEffect, useMemo, useState } from "react";
import type { Fan } from "@/lib/nominate/logic";

/**
 * The people who already asked for this pairing, live from production.
 *
 * ANSWER TO "is this wired up already?": it was not. The engage modal shows
 * supporter faces (ChangeOrgCommentStep renders HexagonVoterAvatar rows off
 * the signatures API); this stage had no fan data of any kind, so the payoff
 * card stated a count with nobody behind it.
 *
 * It is wired here for REAL pairings only. `payoffFor` already splits the two
 * cases, and only the "join" branch has fans: a pairing a fan just invented
 * has nobody, and borrowing faces from another nomination to decorate it
 * would be inventing supporters for a nomination that does not exist.
 *
 * It reads PRODUCTION through /api/prototypes/nominate-supporters, whose
 * handler waits in legacy/to-port/api/prototypes/nominate-supporters.ts (not
 * served since 2026-10-15; the App Router's /nominate reads its faces from
 * services/nominationSupporters instead). Going straight at this app's own API was the obvious first build and it is
 * wrong: locally and on a branch preview that API reads STAGING, where the
 * signatures on this very nomination are test rows ("asdasd", "sdaas",
 * "anonymous_86") and every single avatar is null. A row of faces backed by
 * that reads as a broken image chain rather than as real support.
 */

export interface FansState {
  fans: Fan[];
  /** Total signatures on the nomination, which is larger than `fans`. */
  total: number;
  loading: boolean;
}

const IDLE: FansState = { fans: [], total: 0, loading: false };
const LOADING: FansState = { fans: [], total: 0, loading: true };

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => Array.from(p)[0] ?? "")
      .join("")
      .toUpperCase() || "?"
  );
}

export function useNominationFans(
  showSlug: string | null,
  handle: string | null,
  enabled: boolean,
  limit = 12
): FansState {
  // The request this render wants, or null when there is nothing to ask for. A new
  // object per period of asking, so turning the same pairing off and on asks again.
  const request = useMemo(
    () =>
      enabled && showSlug && handle
        ? {
            url: `/api/prototypes/nominate-supporters?slug=${encodeURIComponent(
              showSlug
            )}&handle=${encodeURIComponent(handle)}&limit=${limit}`,
          }
        : null,
    [enabled, showSlug, handle, limit]
  );
  // The last answer, tagged with the request it answers. Idle and loading are derived
  // from it, so the effect only sets state from the response.
  const [answer, setAnswer] = useState<{ request: object; fans: Fan[]; total: number } | null>(
    null
  );

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();

    (async () => {
      try {
        const res = await fetch(request.url, { signal: controller.signal });
        const body = await res.json();
        const rows: { id: string; name: string; imageUrl: string }[] =
          body?.data?.supporters ?? [];
        const total: number = body?.data?.total ?? rows.length;

        const fans: Fan[] = rows.map((r, i) => ({
          id: String(r.id ?? i),
          name: r.name || "Supporter",
          imageUrl: r.imageUrl ?? "",
          initials: initialsOf(r.name || "Supporter"),
        }));
        setAnswer({ request, fans, total });
      } catch (e) {
        // A superseded request is not a failure; the next run owns the state.
        if ((e as Error)?.name === "AbortError") return;
        // Anything else degrades to "no faces" rather than to an error state.
        // Faces are enrichment on a card whose count is already true.
        setAnswer({ request, fans: [], total: 0 });
      }
    })();

    return () => controller.abort();
  }, [request]);

  return useMemo(() => {
    if (!request) return IDLE;
    if (answer?.request !== request) return LOADING;
    return { fans: answer.fans, total: answer.total, loading: false };
  }, [request, answer]);
}
