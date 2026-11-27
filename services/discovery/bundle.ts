import { sql, type SQL, type WithSubquery } from "drizzle-orm";
import type { Db } from "@/db/client";
import { jsonRows, runBundle } from "@/db/bundle";
import { nominationPledgeTotalsQuery, toNominationPledgeTotalsRow, type NominationPledgeTotalsRow } from "@/services/pledges/public";
import { paidBoostRowsQuery, toNominationBoostRow, type NominationBoostRow } from "@/services/boosts/reads";
import { featuredJson, toFeaturedNomination } from "./featured";
import {
  rankedJson,
  rankNominationsOrder,
  rankNominationsQuery,
  toRankedNomination,
  toRankedPodcast,
  toRankedSpeaker,
  toTopShowEpisode,
  type RankNominationsQuery,
  type RankPodcastsQuery,
  type RankSpeakersQuery,
  type TopShowEpisode,
} from "./rankings";
import type { FeaturedNomination, RankedNomination, RankedPodcast, RankedSpeaker } from "./types";

/**
 * What a site-wide discovery bundle reads: named rankings of each subject (each the core's own
 * query), the admin-pinned strip, the saved episode page's pick, and the money of the shows some
 * nomination rankings list. Every part is optional.
 */
export interface DiscoveryBundleQuery {
  nominations?: Record<string, RankNominationsQuery>;
  podcasts?: Record<string, RankPodcastsQuery>;
  speakers?: Record<string, RankSpeakersQuery>;
  featured?: boolean;
  topShowEpisode?: RankPodcastsQuery;
  /**
   * The grids' money (public pledge totals, paid boost rows) of every show these nomination rankings
   * list (names in `nominations`), read over the rankings' rows in the same statement, as a grid's money
   * read by show ids (`nominationPledgeTotalsQuery`, `paidBoostRowsQuery`).
   */
  money?: readonly string[];
}

/** The grids' money rows, as `listNominationPledgeTotals` and `listPaidBoostRows` return them. */
export interface DiscoveryMoney {
  pledges: NominationPledgeTotalsRow[];
  boosts: NominationBoostRow[];
}

export interface DiscoveryBundle<Q extends DiscoveryBundleQuery> {
  nominations: { [K in keyof Q["nominations"]]: RankedNomination[] };
  podcasts: { [K in keyof Q["podcasts"]]: RankedPodcast[] };
  speakers: { [K in keyof Q["speakers"]]: RankedSpeaker[] };
  featured: FeaturedNomination[];
  topShowEpisode: TopShowEpisode | null;
  /** Null unless asked (`money`). */
  money: DiscoveryMoney | null;
}

/**
 * SITE-WIDE DISCOVERY READS IN ONE STATEMENT (docs/playbooks/services.md §4): the rankings
 * (`rankNominations`, `rankPodcasts`, `rankSpeakers`), the pinned strip (`listFeaturedNominations`) and
 * the saved episode pick (`getTopShowNewestEpisode`) that one cached tier reads together, each through
 * its core's builder and mapped by its core's mapper, so every part is byte-identical to its runner.
 * The app shell's reads (`app/_shared/lib/shellReads.ts`) are one such bundle. None is per viewer.
 * With `money`, the rankings it names are CTEs, each read once by its own column and the money's show list.
 */
export async function getDiscoveryBundle<Q extends DiscoveryBundleQuery>(db: Db, query: Q): Promise<DiscoveryBundle<Q>> {
  const columns: Record<string, SQL> = {};
  const ctes: WithSubquery[] = [];
  const named = <T>(prefix: string, parts: Record<string, T> | undefined, json: (db: Db, q: T) => SQL) => {
    for (const [name, q] of Object.entries(parts ?? {})) columns[`${prefix}:${name}`] = json(db, q);
  };
  named("n", query.nominations, rankedJson.nominations);
  const shows = (query.money ?? []).map((name, i) => {
    const q = query.nominations?.[name];
    if (!q) throw new Error(`[discovery bundle] money over "${name}": no such nomination ranking`);
    const cte = db.$with(`money_rank_${i}`).as(rankNominationsQuery(db, q));
    ctes.push(cte);
    columns[`n:${name}`] = jsonRows(sql`${cte}`, rankNominationsOrder(q));
    return sql`select ${sql.identifier("podcastId")} from ${cte}`;
  });
  if (query.money) {
    const podcastsIn = shows.length ? sql.join(shows, sql` union `) : sql`select null::uuid where false`;
    columns.money_pledges = jsonRows(nominationPledgeTotalsQuery(db, { podcastsIn }));
    columns.money_boosts = jsonRows(paidBoostRowsQuery(db, { podcastsIn }));
  }
  named("p", query.podcasts, rankedJson.podcasts);
  named("s", query.speakers, rankedJson.speakers);
  if (query.featured) columns.featured = featuredJson(db);
  if (query.topShowEpisode) columns.episode = rankedJson.topShowEpisode(db, query.topShowEpisode);
  const row = (Object.keys(columns).length ? await runBundle(db, columns, ctes) : {}) as Record<string, unknown>;

  const mapped = <T, R>(prefix: string, parts: Record<string, unknown> | undefined, map: (raw: R) => T) =>
    Object.fromEntries(Object.keys(parts ?? {}).map((name) => [name, ((row[`${prefix}:${name}`] ?? []) as R[]).map(map)]));
  return {
    nominations: mapped("n", query.nominations, toRankedNomination),
    podcasts: mapped("p", query.podcasts, toRankedPodcast),
    speakers: mapped("s", query.speakers, toRankedSpeaker),
    featured: ((row.featured ?? []) as Parameters<typeof toFeaturedNomination>[0][]).map(toFeaturedNomination),
    topShowEpisode: toTopShowEpisode((row.episode ?? null) as Parameters<typeof toTopShowEpisode>[0]),
    money: query.money
      ? {
          pledges: ((row.money_pledges ?? []) as Parameters<typeof toNominationPledgeTotalsRow>[0][]).map(toNominationPledgeTotalsRow),
          boosts: ((row.money_boosts ?? []) as Parameters<typeof toNominationBoostRow>[0][]).map(toNominationBoostRow),
        }
      : null,
  } as DiscoveryBundle<Q>;
}
