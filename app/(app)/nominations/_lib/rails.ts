import { NOMINATIONS_INDEX_LIMITS as LIMITS } from "@/lib/browse/pageLimits";
import type { ExploreQuestionCard } from "@/lib/explore/types";
import { dedupeRising, domainShelfInOrder, topTagsByCount } from "@/app/_shared/lib/browseLogic";
import type { NominationPools } from "./loaders";

/**
 * The rails' rows, in order: the densest domains as shelves (each in the trending order), the
 * newest nominations not in the grid's first page, the top questions. A rail without enough rows
 * is empty and not drawn. The rails and their skeleton fit both read it.
 */
export function nominationRails(pools: NominationPools, questions: ExploreQuestionCard[]) {
  return {
    tagShelves: topTagsByCount(pools.tags, LIMITS.shelfDomains)
      .map((tag) => ({ tag, rows: domainShelfInOrder(pools.trending, tag.slug, LIMITS.shelfMin) }))
      .filter((shelf) => shelf.rows.length > 0),
    fresh: dedupeRising(
      pools.newest,
      pools.trending.slice(0, LIMITS.gridPage).map((n) => n.id),
    ).slice(0, LIMITS.newRail),
    questions: questions.length >= 3 ? questions : [],
  };
}
