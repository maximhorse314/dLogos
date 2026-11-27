// components/admin/hub/data/mockSearch.ts
import type { HubEntity, HubEntityKind, HubSearchSource } from "../types";
import type { HubFixture } from "./fixtures";

/** Phase-1 search: a substring match over the fixtures. Phase 3/4 swaps in the real endpoints
 *  (`/api/v2/podcasts?search=`, `/api/v2/profiles/search?…&skipAutoCreate=true`, nominations). */
export function createMockHubSearchSource(fixtures: HubFixture[]): HubSearchSource {
  return {
    async search(kind: HubEntityKind, query: string): Promise<HubEntity[]> {
      const q = query.trim().toLowerCase();
      return fixtures
        .map((f) => f.entity)
        .filter((e) => e.kind === kind)
        .filter((e) => !q || e.name.toLowerCase().includes(q) || (e.speaker?.xHandle ?? "").toLowerCase().includes(q));
    },
  };
}
