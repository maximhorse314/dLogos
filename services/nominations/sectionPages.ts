import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonOne, jsonRows, pageOf, rowOf, runBundle } from "@/db/bundle";
import type { ResolvedBeneficiary } from "@/interfaces/pledge";
import { catalystsQuery, toCatalystRow } from "@/services/catalysts/list";
import type { CatalystsPage } from "@/services/catalysts/types";
import { toVoicesPage, voicesPageColumns, type VoicesPage, type VoicesRaw } from "@/services/media/embedded";
import { beneficiaryColumns, toBeneficiariesBySlug, type BeneficiaryRaw } from "@/services/pledges/beneficiaryReads";
import { topicRowsJson, topicTabCountsQuery, toTopicTabCounts, type TopicFilter, type TopicsWithStatsQuery, type TopicTabCounts, type TopicWithStatsRow } from "@/services/topics/reads";
import { nominationKeys } from "./pairKeys";
import { nominationUpdatesQuery } from "./updates";
import type { NominationPair, NominationUpdate, NominationUpdatesPage } from "./types";

export interface NominationSectionPagesQuery {
  /** The route's two slugs: the statement resolves the pair itself. */
  pair: NominationPair;
  /** What People Are Saying's first page (`listVoicesPage`, "All"). */
  voices: { shown: number };
  /** Shape the Conversation's first page and its tab counts (`readTopicsPage`), over the pair. */
  shape: { rows: TopicsWithStatsQuery; counts: TopicFilter };
  catalysts: { limit: number };
  updates: { limit: number };
}

/** Each part as its own runner answers it. */
export interface NominationSectionPages {
  /** `findBeneficiariesBySlug`'s answer. */
  beneficiaries: ResolvedBeneficiary[] | null;
  /** `listVoicesPage`'s answer. */
  voices: VoicesPage;
  /** `readTopicsPage`'s answer. */
  shape: { rows: TopicWithStatsRow[]; counts: TopicTabCounts };
  /** `listCatalysts`' answer. */
  catalysts: CatalystsPage;
  /** `listNominationUpdates`' answer. */
  updates: NominationUpdatesPage;
}

type RawRow = { row: unknown; total: number };

/**
 * THE NOMINATION PAGE'S SECTION PAGES, ONE statement (content tier, by the route's slugs): the Pledges
 * section's beneficiaries (`beneficiaryColumns`), the first pages of What People Are Saying
 * (`voicesPageColumns`), Shape the Conversation with its tab counts (`topicRowsJson`,
 * `topicTabCountsQuery`), Key Catalysts (`catalystsQuery`) and Updates (`nominationUpdatesQuery`): each
 * the owning service's builder, the same one its runner and the section's Server Action read, mapped by
 * the same mapper. One statement because they land together anyway (the sections below the fold) and
 * share a tier and a key, so the page's first wave stays inside the connections a warm server keeps
 * open (docs/playbooks/services.md §4).
 */
export async function getNominationSectionPages(db: Db, query: NominationSectionPagesQuery): Promise<NominationSectionPages> {
  const keys = nominationKeys(query.pair);
  const voices = voicesPageColumns(db, { surface: "nomination", ...keys, shown: query.voices.shown });
  if (!voices) throw new Error("[sectionPages] a nomination by its slugs always scopes a voices list");
  const columns: Record<string, SQL | SQL.Aliased> = {
    ...beneficiaryColumns(db, keys),
    ...voices,
    shape_rows: topicRowsJson(db, query.shape.rows),
    shape_counts: jsonOne(topicTabCountsQuery(db, query.shape.counts)),
    catalysts: jsonRows<RawRow>(catalystsQuery(db, { ...keys, limit: query.catalysts.limit }), sql`s.n`),
    updates: jsonRows<RawRow>(nominationUpdatesQuery(db, { pair: keys, limit: query.updates.limit }), sql`s.n`),
  };
  const row = (await runBundle(db, columns)) as Record<string, unknown>;
  const catalysts = pageOf(row.catalysts as RawRow[], (raw) => toCatalystRow(raw as Parameters<typeof toCatalystRow>[0]));
  const updates = pageOf(row.updates as RawRow[], (raw) => raw.row as NominationUpdate);
  return {
    beneficiaries: toBeneficiariesBySlug(row as unknown as BeneficiaryRaw),
    voices: toVoicesPage(row.merged as VoicesRaw[], null),
    shape: { rows: (row.shape_rows as { row: TopicWithStatsRow }[]).map(rowOf<TopicWithStatsRow>), counts: toTopicTabCounts(row.shape_counts as Record<string, unknown> | null) },
    catalysts: { catalysts: catalysts.rows, total: catalysts.total },
    updates: { updates: updates.rows, total: updates.total },
  };
}
