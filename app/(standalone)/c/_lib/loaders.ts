import { cache } from "react";
import { callService } from "@/lib/services/callService";
import { logEvent } from "@/lib/errors";
import { getCatalystPageHead, listCatalystPageOthers, type CatalystOtherNomination } from "@/services/catalysts";
import { parseCatalystNominationParam } from "@/lib/catalysts/paths";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { inWave2, startWave1 } from "@/app/_shared/lib/waves";

/**
 * THE CATALYST PAGE'S READS, per request (the page is not saved: its words follow the link and its
 * counts are live; caching playbook §4). Two statements, both keyed by the route's identifier and the
 * link (`?claim`, `nom=`), so neither waits for the other's ids (docs/playbooks/services.md §4, "Two
 * waves"): the head (the hero, the card, the metadata and its og facts: wave 1) and the "Also from" list
 * (below the hero: wave 2, once the head has settled). Primitives only, so
 * `cache()` hands every caller in a request the same promise.
 */

/** The head: the entity read, and the one that carries the 404 (null: nothing to show). A failed read throws to the region's error boundary. */
export const loadCatalystHead = cache((identifier: string, invite: boolean, focusKey: string | null) =>
  callService((db, i: { identifier: string; invite: boolean; focusKey: string | null }) =>
    getCatalystPageHead(db, i.identifier, { invite: i.invite, focus: parseCatalystNominationParam(i.focusKey) }),
  { identifier, invite, focusKey }).then((r) => r.data),
);

/** The other nominations, below the hero: a failed read logs and lists none. */
export const loadCatalystOthers = cache(
  async (identifier: string, invite: boolean, focusKey: string | null): Promise<CatalystOtherNomination[]> => {
    try {
      const { data } = await inWave2(() =>
        callService(
          (db, i: { identifier: string; invite: boolean; focusKey: string | null }) =>
            listCatalystPageOthers(db, i.identifier, { invite: i.invite, focus: parseCatalystNominationParam(i.focusKey) }),
          { identifier, invite, focusKey },
        ),
      );
      return data;
    } catch (error) {
      rethrowNextErrors(error);
      logEvent("warn", "[catalyst] other nominations read failed", { identifier, error });
      return [];
    }
  },
);

const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * TWO WAVES PER REQUEST: `generateMetadata` and the hero region call this first. Wave 1, the head (the
 * top of the page); wave 2, once it has settled, the "Also from" list. Starting only: each region handles
 * its own read's failure.
 */
export const startCatalystReads = cache((identifier: string, invite: boolean, focusKey: string | null): void => {
  start(() => startWave1(() => loadCatalystHead(identifier, invite, focusKey)));
  start(() => loadCatalystOthers(identifier, invite, focusKey));
});
