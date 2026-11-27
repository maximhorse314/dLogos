import { cache } from "react";
import { startWave1 } from "@/app/_shared/lib/waves";
import { loadBoardBundle, loadSuggestionsBundle, loadTrending, loadUpdates } from "./loaders";

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"): every dashboard read is keyed by the
 * verified viewer or by nothing, so none waits for another's ids. Wave 1 is the top of the page: the
 * board statement (the greeting, the campaigns, the watchlist). Wave 2, once it has settled (`inWave2`, in
 * each loader): the suggestions statement (the band below the board), the site's updates and the trending
 * deck, both cached for every viewer, so a warm server sends only the board, then the suggestions. The
 * trending deck is started for every fan, although only a fan whose favourite shows hold fewer than
 * `HOME_SUGGESTIONS` nominations shows it (`suggestionsModel`): waiting for the suggestions bundle to say
 * so would make it a third wave, and a cold instance pays one statement for it, a warm one none. Starting
 * only: each loader degrades on its own, and the regions await them (`model.ts`).
 */
const start = (read: () => Promise<unknown>) => void read().catch(() => {});

export const startHomeReads = cache((profileId: string, email: string | null, backer: string | null): void => {
  start(() => startWave1(() => loadBoardBundle(profileId, email, backer)));
  start(() => loadSuggestionsBundle(profileId));
  start(loadUpdates);
  start(loadTrending);
});
