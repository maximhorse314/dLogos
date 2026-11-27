import { and, asc, desc, eq, inArray, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { nominationBoosts as nb, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { isoText, jsonFields, jsonObject, jsonRows, rowColumns, rowOf, runBundle, type IdRef } from "@/db/bundle";
import { iso } from "@/services/discovery/rows";
import { jsonFlag } from "@/services/nominations/pageShared";
import type { SignerMoney } from "@/services/nominations/types";
import { anyOf, coversNothing, type NominationTotalsScope } from "@/services/pledges/public";

/**
 * THE BOOST READS, on Drizzle (a boost is a one-off paid Checkout, money already moved). Each is
 * the SQL function or route body named on it; the parity tests run the functions beside them.
 * Only `paid` boosts count anywhere.
 */

const num = (value: unknown) => Number(value ?? 0);

/** The boost's nominee, by profile id (a person's identity; the row's X handle is display only). */
function nominee(nomineeProfileId: string | null | undefined): SQL | undefined {
  return nomineeProfileId ? eq(nb.nomineeProfileId, nomineeProfileId) : undefined;
}

export interface NominationBoostSubject {
  podcastId: string;
  /** The nominee, by profile id. */
  nomineeProfileId?: string | null;
}

/**
 * THE BOOST SUMMARY RULE (builder), `get_nomination_boost_summary`: a nomination's paid boost count and
 * total as one JSON object (`{ boost_count, total_amount_cents }`).
 */
export function boostSummaryQuery(db: Db, { podcastId, nomineeProfileId }: { podcastId: IdRef; nomineeProfileId: IdRef }) {
  return db
    .select({
      summary: sql<{ boost_count: number; total_amount_cents: number }>`json_build_object('boost_count', count(*)::bigint, 'total_amount_cents', coalesce(sum(${nb.amountCents}), 0)::bigint)`.as("summary"),
    })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.nomineeProfileId, nomineeProfileId), eq(nb.status, "paid")));
}

/** A nomination's paid boost count and total (`boostSummaryQuery`): one statement. Zero for no nominee. */
export async function getBoostSummary(db: Db, { podcastId, nomineeProfileId }: NominationBoostSubject): Promise<{ boost_count: number; total_amount_cents: number }> {
  if (!nomineeProfileId) return { boost_count: 0, total_amount_cents: 0 };
  const [row] = await boostSummaryQuery(db, { podcastId, nomineeProfileId });
  return { boost_count: num(row?.summary.boost_count), total_amount_cents: num(row?.summary.total_amount_cents) };
}

/** One viewer's paid boosts on a nomination (the share sheet's "my boost"; the page's `my_*` figures). */
export async function getViewerBoostTotal(
  db: Db,
  { podcastId, nomineeProfileId, profileId }: NominationBoostSubject & { profileId: string },
): Promise<{ my_amount_cents: number; my_boost_count: number; my_last_paid_at: string | null }> {
  if (!nomineeProfileId) return { my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };
  const [row] = await viewerBoostTotalQuery(db, { podcastId, nomineeProfileId, profileId });
  return { my_amount_cents: num(row?.total), my_boost_count: num(row?.count), my_last_paid_at: iso(row?.last) };
}

/**
 * THE VIEWER'S BOOST RULE (builder, `db/list.ts`): one profile's paid boosts on the pair, as one row
 * (`count`, `total` cents, `last` paid at). No switch: the caller applies the show's `boost_enabled`.
 */
export function viewerBoostTotalQuery(db: Db, { podcastId, nomineeProfileId, profileId }: { podcastId: IdRef; nomineeProfileId: IdRef; profileId: string }) {
  return db
    .select({
      count: sql<string>`count(*)::bigint`.as("count"),
      total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint`.as("total"),
      last: sql<string | null>`max(${nb.paidAt})`.as("last"),
    })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.status, "paid"), eq(nb.profileId, profileId), eq(nb.nomineeProfileId, nomineeProfileId)));
}

export interface BoostHistoryItem {
  id: string;
  amount_cents: number;
  paid_at: string | null;
  display_name: string;
  avatar_url: string | null;
  profile_id: string | null;
}

/**
 * A nomination's latest paid boosts (the money badge's "Top boosters"; the retired `boost-history`
 * route's body): the booster's profile name, else the name they typed at Checkout, else
 * "Supporter" for a signed-in booster or "Anonymous".
 */
export async function listBoostHistory(db: Db, { podcastId, nomineeProfileId, limit = 5 }: NominationBoostSubject & { limit?: number }): Promise<BoostHistoryItem[]> {
  const scope = nominee(nomineeProfileId);
  if (!scope) return [];
  const rows = await db
    .select({
      id: nb.id,
      amountCents: nb.amountCents,
      paidAt: nb.paidAt,
      profileId: nb.profileId,
      metadata: nb.metadata,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      imageUrl: profiles.imageUrl,
    })
    .from(nb)
    .leftJoin(profiles, eq(profiles.id, nb.profileId))
    .where(and(eq(nb.podcastId, podcastId), eq(nb.status, "paid"), scope))
    .orderBy(sql`${nb.paidAt} desc nulls first`)
    .limit(limit);
  return rows.map((row) => {
    const fullName = [row.firstName?.trim() || "", row.lastName?.trim() || ""].filter(Boolean).join(" ").trim();
    const storedName = ((row.metadata as { booster_name?: string | null } | null)?.booster_name ?? "").trim();
    return {
      id: row.id,
      amount_cents: row.amountCents,
      paid_at: iso(row.paidAt),
      display_name: fullName || storedName || (row.profileId ? "Supporter" : "Anonymous"),
      avatar_url: row.imageUrl ?? null,
      profile_id: row.profileId,
    };
  });
}

export interface NominationPageBoosting {
  boost_enabled: boolean;
  podcast_id: string | null;
  nominee_profile_id: string | null;
  boost_count: number;
  total_amount_cents: number;
  boosts: { id: string; amount_cents: number; paid_at: string | null; profile_id: string | null; display_name: string | null; avatar_url: string | null }[];
  my_amount_cents: number;
  my_boost_count: number;
  my_last_paid_at: string | null;
}

const NO_BOOSTS = { boost_count: 0, total_amount_cents: 0, boosts: [], my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };

/**
 * `get_nomination_page_boosting`: the nomination page's boost board by slugs, gated on the show's
 * `page_config.boost_enabled` (on unless set false); with a viewer, that viewer's own figures.
 */
export async function getNominationPageBoosting(
  db: Db,
  { podcastSlug, nomineeSlug, limit = 10, viewerProfileId }: { podcastSlug: string; nomineeSlug: string; limit?: number | null; viewerProfileId?: string | null },
): Promise<NominationPageBoosting> {
  // The two slugs in one round trip (each lookup is its own query).
  const [[podcast], [person]] = await Promise.all([
    db.select({ id: podcasts.id, config: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, nomineeSlug)).limit(1),
  ]);
  if (!podcast) return { boost_enabled: false, podcast_id: null, nominee_profile_id: null, ...NO_BOOSTS };
  const enabled = jsonFlag((podcast.config as { boost_enabled?: unknown } | null)?.boost_enabled) ?? true;
  const nomineeProfileId = person?.id ?? null;
  if (!enabled || !nomineeProfileId) return { boost_enabled: enabled, podcast_id: podcast.id, nominee_profile_id: nomineeProfileId, ...NO_BOOSTS };

  const subject = { podcastId: podcast.id, nomineeProfileId };
  const [board, mine] = await Promise.all([
    runBundle(db, boostBoardColumns(db, { ...subject, limit })),
    viewerProfileId ? getViewerBoostTotal(db, { ...subject, profileId: viewerProfileId }) : Promise.resolve(null),
  ]);
  return {
    ...toNominationPageBoosting({ ...subject, enabled: true }, board),
    my_amount_cents: mine?.my_amount_cents ?? 0,
    my_boost_count: mine?.my_boost_count ?? 0,
    my_last_paid_at: mine?.my_last_paid_at ?? null,
  };
}

export type BoostListRow = NominationPageBoosting["boosts"][number];

/**
 * THE BOOST LIST (builder, `db/bundle.ts`): a nomination's paid boosts, latest paid first (the id orders
 * a tie, which the function left to the plan), the first `limit` (all with `null`), each named by its
 * booster's profile ("First Last", else null). Null for an empty page (`limit` 0). The page is chosen
 * on the index (ids and sort keys only); the profile join and the JSON are built for its rows alone.
 * A bundle orders its rows by `BOOST_LIST_ORDER`.
 */
export function boostListQuery(db: Db, { podcastId, nomineeProfileId, limit = 10 }: { podcastId: IdRef; nomineeProfileId: IdRef; limit?: number | null }) {
  if (limit === 0) return null;
  const keys = db
    .select({ id: nb.id, paid_at: nb.paidAt })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.nomineeProfileId, nomineeProfileId), eq(nb.status, "paid")))
    .orderBy(desc(nb.paidAt), asc(nb.id));
  const page = (limit == null ? keys : keys.limit(limit)).as("page");
  const row = jsonObject({
    id: nb.id,
    amount_cents: nb.amountCents,
    paid_at: isoText(nb.paidAt),
    profile_id: nb.profileId,
    display_name: sql`nullif(trim(both ' ' from coalesce(${profiles.firstName}, '') || ' ' || coalesce(${profiles.lastName}, '')), '')`,
    avatar_url: profiles.imageUrl,
  });
  const order = [desc(page.paid_at), asc(page.id)];
  return db
    .select(rowColumns(row, order))
    .from(page)
    .innerJoin(nb, eq(nb.id, page.id))
    .leftJoin(profiles, eq(profiles.id, nb.profileId))
    .orderBy(...order);
}

type RawRow = { row: unknown };

/** A bundle's columns for a nomination's boost board: the summary (`boostSummaryQuery`) and the list's page (`boostListQuery`). */
export function boostBoardColumns(db: Db, query: { podcastId: IdRef; nomineeProfileId: IdRef; limit?: number | null }) {
  const list = boostListQuery(db, query);
  return {
    boost_summary: sql<{ boost_count: number; total_amount_cents: number } | null>`(${boostSummaryQuery(db, query)})`,
    boost_list: list ? jsonRows<RawRow>(list, sql`s.n`) : sql<RawRow[]>`'[]'::json`,
  };
}

/** The raw board a bundle row carries (`boostBoardColumns`). */
export interface BoostBoardRaw {
  boost_summary: { boost_count: number; total_amount_cents: number } | null;
  boost_list: RawRow[];
}

const NO_VIEWER_BOOSTS = { my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };

/** The page's boost board from a bundle's row (`boostBoardColumns`); `enabled` is the show's `boost_enabled`. No viewer figures. */
export function toNominationPageBoosting(
  { podcastId, nomineeProfileId, enabled }: { podcastId: string; nomineeProfileId: string; enabled: boolean },
  board: BoostBoardRaw | null,
): NominationPageBoosting {
  if (!enabled || !board) return { boost_enabled: enabled, podcast_id: podcastId, nominee_profile_id: nomineeProfileId, ...NO_BOOSTS };
  return {
    boost_enabled: true,
    podcast_id: podcastId,
    nominee_profile_id: nomineeProfileId,
    boost_count: num(board.boost_summary?.boost_count),
    total_amount_cents: num(board.boost_summary?.total_amount_cents),
    boosts: board.boost_list.map(rowOf<BoostListRow>),
    ...NO_VIEWER_BOOSTS,
  };
}

/**
 * The page's boost board by ids: `getNominationPageBoosting` without the slug lookups and the switch
 * read (`enabled` is the show's `boost_enabled`, which the page already holds), with no viewer. One
 * statement, none while boosting is off.
 */
export async function getNominationBoostBoard(
  db: Db,
  query: { podcastId: string; nomineeProfileId: string; enabled: boolean; limit?: number | null },
): Promise<NominationPageBoosting> {
  const board = query.enabled ? await runBundle(db, boostBoardColumns(db, query)) : null;
  return toNominationPageBoosting(query, board);
}

/**
 * THE BOOSTED-SIGNER RULE (builder, `db/bundle.ts`): paid boost cents per profile on the pair, with the
 * latest boost's `paid_at` (`last_at`, the money's own time), for these profiles (ids, or a subquery of
 * them, e.g. a supporters page in a bundle's CTE). No switch: the caller applies the show's `boost_enabled`.
 */
export function boostedCentsQuery(db: Db, { podcastId, nomineeProfileId, profileIds }: { podcastId: IdRef; nomineeProfileId: IdRef; profileIds: string[] | SQLWrapper }) {
  return db
    .select({ profileId: sql<string>`${nb.profileId}`.as("profile_id"), cents: sql<string>`sum(${nb.amountCents})::bigint`.as("cents"), lastAt: sql<string | null>`max(${nb.paidAt})`.as("last_at") })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.nomineeProfileId, nomineeProfileId), eq(nb.status, "paid"), inArray(nb.profileId, profileIds)))
    .groupBy(nb.profileId);
}

/** `get_nomination_boosted_profile_ids`: which of these profiles boosted the pair, with their paid cents and latest boost's `paid_at`; nothing while the show has boosting off. */
export async function getBoostedProfileIds(
  db: Db,
  { podcastId, nomineeProfileId, profileIds }: { podcastId: string; nomineeProfileId: string; profileIds: string[] },
): Promise<Map<string, SignerMoney>> {
  if (profileIds.length === 0) return new Map();
  const [podcast] = await db.select({ config: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1);
  if (!(jsonFlag((podcast?.config as { boost_enabled?: unknown } | null)?.boost_enabled) ?? true)) return new Map();
  const rows = await boostedCentsQuery(db, { podcastId, nomineeProfileId, profileIds });
  return new Map(rows.map((r) => [r.profileId as string, { cents: num(r.cents), lastAt: iso(r.lastAt) }]));
}

export interface NominationBoostRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number;
  profile_id: string | null;
}

/**
 * THE GRID BOOST ROWS RULE (builder): every paid boost of these shows (or the shows a subquery selects; else
 * these nominees, else the pairs subquery's), at most 5000 rows. Rows map with `toNominationBoostRow`.
 */
export function paidBoostRowsQuery(db: Db, scope: NominationTotalsScope) {
  const { podcastIds = [], nomineeProfileIds = [] } = scope;
  return db
    .select(jsonFields({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, profileId: nb.profileId }))
    .from(nb)
    .where(
      and(
        eq(nb.status, "paid"),
        podcastIds.length > 0
          ? anyOf(nb.podcastId, podcastIds)
          : scope.podcastsIn
            ? sql`${nb.podcastId} in (${scope.podcastsIn})`
            : nomineeProfileIds.length > 0
              ? anyOf(nb.nomineeProfileId, nomineeProfileIds)
              : scope.pairs
                ? sql`(${nb.podcastId}, ${nb.nomineeProfileId}) in (${scope.pairs})`
                : sql`false`,
      ),
    )
    .limit(5000);
}

/** A `paidBoostRowsQuery` row (awaited, or inside JSON) in the grid's shape. */
export function toNominationBoostRow(r: Record<"podcastId" | "nomineeProfileId" | "xHandle" | "amountCents" | "profileId", unknown>): NominationBoostRow {
  return {
    podcast_id: r.podcastId as string,
    nominee_profile_id: (r.nomineeProfileId as string | null) ?? null,
    x_handle: (r.xHandle as string | null) ?? null,
    amount_cents: r.amountCents as number,
    profile_id: (r.profileId as string | null) ?? null,
  };
}

/** Every paid boost of these shows (else these nominees, else the pairs subquery's), for the grids' boost chips (at most 5000 rows). */
export async function listPaidBoostRows(db: Db, scope: NominationTotalsScope): Promise<NominationBoostRow[]> {
  if (coversNothing(scope)) return [];
  return (await paidBoostRowsQuery(db, scope)).map(toNominationBoostRow);
}
