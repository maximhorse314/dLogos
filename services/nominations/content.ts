import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonRows, pageOf, rowOf, runBundle, type ListPage } from "@/db/bundle";
import { embeddedMediaQuery, type EmbeddedListRow } from "@/services/media/embedded";
import { discoveryColumns, toDiscoveryBundle, type DiscoveryLimits } from "./discovery";
import { sectionsColumns, toSectionsBundle } from "./sections";
import { nominationKeys } from "./pairKeys";
import type { NominationPageDiscoveryBundle, NominationPageSectionsBundle, NominationPageSectionsQuery } from "./types";

export interface NominationPageContentQuery extends NominationPageSectionsQuery {
  discoveryLimits?: DiscoveryLimits;
  /** The Deep Dive card's first page of approved links. */
  deepDiveLinks: number;
}

export interface NominationPageContent {
  /** `getNominationPageSections`' answer; null when the pair has no nomination. */
  sections: NominationPageSectionsBundle | null;
  /** `getNominationPageDiscovery`'s answer; null when either slug is unknown. */
  discovery: NominationPageDiscoveryBundle | null;
  /** The pair's approved links, in order, with their true total (`embeddedMediaQuery`). */
  deep_dive: ListPage<EmbeddedListRow>;
}

/**
 * THE NOMINATION PAGE'S CONTENT TIER, ONE statement: the sections bundle (`sectionsColumns`), the
 * discovery footer (`discoveryColumns`) and the Deep Dive card's links, by the page's slugs (or ids)
 * resolved in the statement. All three are cached in the same tier under the same key (the route's
 * slugs), so one statement keeps the page's first wave inside the connection pool.
 */
export async function getNominationPageContent(db: Db, query: NominationPageContentQuery): Promise<NominationPageContent> {
  const keys = nominationKeys(query.pair);
  const sections = sectionsColumns(db, keys, query.limits);
  const discovery = discoveryColumns(db, keys, query.discoveryLimits);
  const links = embeddedMediaQuery(db, { surface: "nomination", podcastId: keys.podcastId, nomineeProfileId: keys.nomineeProfileId, assetTypes: ["link"], limit: query.deepDiveLinks });
  const row = (await runBundle(
    db,
    { ...sections.columns, ...discovery.columns, deep_dive: links ? jsonRows(links, sql`s.n`) : sql`'[]'::json` },
    sections.ctes,
  )) as Record<string, unknown>;
  return {
    sections: toSectionsBundle(row, query.sectionDefaults, sections.limits),
    discovery: toDiscoveryBundle(row, discovery.limits),
    deep_dive: pageOf(row.deep_dive as { row: unknown; total?: unknown }[], rowOf<EmbeddedListRow>),
  };
}
