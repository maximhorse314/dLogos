// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
// Updated on merging develop (ce7ade4fe): BLD-2578 (#2563) stamps a signer's boost/pledge with its own time
// (`lastAt`, rows' `boosted_at` / `pledged_at`), the intended new behaviour; nothing else changed.
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { nominationBoosts as nb, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { iso } from "@/services/discovery/rows";
import { jsonFlag } from "./pageShared";
import type { SignerMoney } from "@/services/nominations/types";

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

/** `get_nomination_boost_summary`: a nomination's paid boost count and total. Zero for no nominee. */
export async function getBoostSummary(db: Db, { podcastId, nomineeProfileId }: NominationBoostSubject): Promise<{ boost_count: number; total_amount_cents: number }> {
  const scope = nominee(nomineeProfileId);
  if (!scope) return { boost_count: 0, total_amount_cents: 0 };
  const [row] = await db
    .select({ count: sql<string>`count(*)::bigint`, total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint` })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.status, "paid"), scope));
  return { boost_count: num(row?.count), total_amount_cents: num(row?.total) };
}

/** One viewer's paid boosts on a nomination (the share sheet's "my boost"; the page's `my_*` figures). */
export async function getViewerBoostTotal(
  db: Db,
  { podcastId, nomineeProfileId, profileId }: NominationBoostSubject & { profileId: string },
): Promise<{ my_amount_cents: number; my_boost_count: number; my_last_paid_at: string | null }> {
  const scope = nominee(nomineeProfileId);
  if (!scope) return { my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };
  const [row] = await db
    .select({ count: sql<string>`count(*)::bigint`, total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint`, last: sql<string | null>`max(${nb.paidAt})` })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.status, "paid"), eq(nb.profileId, profileId), scope));
  return { my_amount_cents: num(row?.total), my_boost_count: num(row?.count), my_last_paid_at: iso(row?.last) };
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

  const pair = and(eq(nb.podcastId, podcast.id), eq(nb.nomineeProfileId, nomineeProfileId), eq(nb.status, "paid"));
  const [[totals], list, mine] = await Promise.all([
    db.select({ count: sql<string>`count(*)::bigint`, total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint` }).from(nb).where(pair),
    limit === 0
      ? Promise.resolve([])
      : (() => {
          const q = db
            .select({
              id: nb.id,
              amountCents: nb.amountCents,
              paidAt: nb.paidAt,
              profileId: nb.profileId,
              displayName: sql<string | null>`nullif(trim(both ' ' from coalesce(${profiles.firstName}, '') || ' ' || coalesce(${profiles.lastName}, '')), '')`,
              avatarUrl: profiles.imageUrl,
            })
            .from(nb)
            .leftJoin(profiles, eq(profiles.id, nb.profileId))
            .where(pair)
            .orderBy(desc(nb.paidAt));
          return limit == null ? q : q.limit(limit);
        })(),
    viewerProfileId ? getViewerBoostTotal(db, { podcastId: podcast.id, nomineeProfileId, profileId: viewerProfileId }) : Promise.resolve(null),
  ]);
  return {
    boost_enabled: true,
    podcast_id: podcast.id,
    nominee_profile_id: nomineeProfileId,
    boost_count: num(totals?.count),
    total_amount_cents: num(totals?.total),
    boosts: list.map((b) => ({ id: b.id, amount_cents: b.amountCents, paid_at: iso(b.paidAt), profile_id: b.profileId, display_name: b.displayName, avatar_url: b.avatarUrl })),
    my_amount_cents: mine?.my_amount_cents ?? 0,
    my_boost_count: mine?.my_boost_count ?? 0,
    my_last_paid_at: mine?.my_last_paid_at ?? null,
  };
}

/**
 * `get_nomination_boosted_profile_ids`: which of these signers boosted the pair, with their summed
 * cents and their latest boost's `paid_at`. Nothing when the show has boosting off or no ids are given.
 */
export async function getBoostedProfileIds(
  db: Db,
  { podcastId, nomineeProfileId, profileIds }: { podcastId: string; nomineeProfileId: string; profileIds: string[] },
): Promise<Map<string, SignerMoney>> {
  if (profileIds.length === 0) return new Map();
  const [podcast] = await db.select({ config: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1);
  if (!(jsonFlag((podcast?.config as { boost_enabled?: unknown } | null)?.boost_enabled) ?? true)) return new Map();
  const rows = await db
    .select({ profileId: nb.profileId, cents: sql<string>`sum(${nb.amountCents})::bigint`, lastAt: sql<string | null>`max(${nb.paidAt})` })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.nomineeProfileId, nomineeProfileId), eq(nb.status, "paid"), inArray(nb.profileId, profileIds)))
    .groupBy(nb.profileId);
  return new Map(rows.map((r) => [r.profileId as string, { cents: num(r.cents), lastAt: iso(r.lastAt) }]));
}

export interface NominationBoostRow {
  podcast_id: string;
  nominee_profile_id: string | null;
  x_handle: string | null;
  amount_cents: number;
  profile_id: string | null;
}

/** Every paid boost of these shows (else these nominees), for the grids' boost chips (at most 5000 rows). */
export async function listPaidBoostRows(db: Db, { podcastIds = [], nomineeProfileIds = [] }: { podcastIds?: string[]; nomineeProfileIds?: string[] }): Promise<NominationBoostRow[]> {
  if (podcastIds.length === 0 && nomineeProfileIds.length === 0) return [];
  const rows = await db
    .select({ podcastId: nb.podcastId, nomineeProfileId: nb.nomineeProfileId, xHandle: nb.xHandle, amountCents: nb.amountCents, profileId: nb.profileId })
    .from(nb)
    .where(and(eq(nb.status, "paid"), podcastIds.length > 0 ? inArray(nb.podcastId, podcastIds) : inArray(nb.nomineeProfileId, nomineeProfileIds)))
    .limit(5000);
  return rows.map((r) => ({ podcast_id: r.podcastId, nominee_profile_id: r.nomineeProfileId, x_handle: r.xHandle, amount_cents: r.amountCents, profile_id: r.profileId }));
}
