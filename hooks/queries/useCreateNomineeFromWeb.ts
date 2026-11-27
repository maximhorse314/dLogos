// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useMutation } from "@tanstack/react-query";
import type { CreateFromWebData } from "@/services/webPeopleSearch/types";

/** Turn a cached web-search result into a profiles row through the `mintWebPersonAction` Server
 *  Action (the retired `POST /api/v2/profiles/from-web-search`). The action captures
 *  `nominee_created` on a real create, so every caller (the admin hosts review, the engage picker)
 *  inherits tracking. * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useCreateNomineeFromWeb() {
  return useMutation<
    CreateFromWebData,
    Error,
    { search_id: string; person_key: string; force?: boolean; surface: string }
  >({
    mutationFn: async ({ search_id, person_key, force, surface }) => {
      // Loaded on first use: the admin and Pages trees that mount this hook never load the action's server module up front.
      const { mintWebPersonAction } = await import("@/app/_shared/search/actions");
      const reply = await mintWebPersonAction({ searchId: search_id, personKey: person_key, force, surface });
      if (!reply.success) throw new Error(reply.message || reply.error || "Couldn't add that person.");
      return reply.data;
    },
  });
}
