// FROZEN ORACLE (2026-10-20): the live tier's reads before the live bundle (counts, pledge totals,
// the boost and pledge boards by slugs, per-cause totals, pledge activity), kept only so the parity
// test (nominationLive.pglite.ts) proves the builders and the bundle return the same bytes. Never
// import it from app code.
import { and, asc, count, desc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { nominationBoosts as nb, nominationSignatures, podcastPledges as pp, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeStats } from "@/interfaces/pledge";
import type { PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { iso } from "@/services/discovery/rows";
import { jsonFlag } from "@/services/nominations/pageShared";
import { countsPublicly, isNominationPledgeEnabled, onLeaderboard } from "@/services/pledges/predicates";

type NominationSubject = { podcastId: string; nomineeProfileId: string };

export async function getNominationCounts(db: Db, subject: NominationSubject): Promise<{ signatureCount: number }> {
  const rows = await db
    .select({ signatureCount: count() })
    .from(nominationSignatures)
    .where(and(eq(nominationSignatures.podcastId, subject.podcastId), eq(nominationSignatures.nomineeProfileId, subject.nomineeProfileId)));
  return { signatureCount: Number(rows[0]?.signatureCount ?? 0) };
}

const num = (value: unknown) => Number(value ?? 0);
function nomineeScope(nomineeProfileId: string | null | undefined): SQL | undefined {
  return nomineeProfileId ? eq(pp.nomineeProfileId, nomineeProfileId) : undefined;
}

const backerName = (person: { firstName: PgColumn; lastName: PgColumn; username: PgColumn }, typed: SQL | PgColumn) =>
  sql<string>`coalesce(
    nullif(trim(concat_ws(' ', ${person.firstName}, ${person.lastName})), ''),
    nullif(trim(${person.username}), ''),
    case when ${typed} is not null and position('@' in ${typed}) = 0 then nullif(trim(${typed}), '') end,
    'A backer')`;

export async function getPledgeLeaderboard(
  db: Db,
  { podcastId, nomineeProfileId, limit = 10 }: { podcastId: string; nomineeProfileId: string; limit?: number },
): Promise<PledgeLeaderboardRow[]> {
  const scope = and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId));
  const backerKey = sql`coalesce(${pp.backerId}::text, 'pledge:' || ${pp.id}::text)`;
  const board = db
    .select({
      backerId: sql<string | null>`${pp.backerId}`.as("board_backer_id"),
      backerKey: sql<string>`${backerKey}`.as("board_backer_key"),
      totalCents: sql<string>`sum(${pp.totalAmountCents})::bigint`.as("board_total_cents"),
      earliestAt: sql<string>`min(${pp.createdAt})`.as("board_earliest_at"),
      snapshotName: sql<string | null>`(array_agg(${pp.customerName} order by ${pp.createdAt} asc))[1]`.as("board_snapshot_name"),
    })
    .from(pp)
    .where(and(scope, onLeaderboard()))
    .groupBy(pp.backerId, backerKey)
    .as("board");
  const firstCounted = sql`(select min(${pp.createdAt}) from ${pp} where ${and(scope, countsPublicly())})`;
  const order = [desc(board.totalCents), asc(board.earliestAt), asc(board.backerKey)];
  const rows = await db
    .select({
      rank: sql<number>`(row_number() over (order by ${board.totalCents} desc, ${board.earliestAt} asc, ${board.backerKey} asc))::int`,
      backerId: board.backerId,
      displayName: backerName(profiles, sql`${board.snapshotName}`),
      avatarUrl: profiles.imageUrl,
      totalCents: board.totalCents,
      earliestAt: board.earliestAt,
      isFounder: sql<boolean>`(${board.earliestAt} = ${firstCounted})`,
      namedTotal: sql<string>`count(*) over ()`,
    })
    .from(board)
    .leftJoin(profiles, eq(profiles.id, board.backerId))
    .orderBy(...order)
    .limit(Math.min(Math.max(limit ?? 10, 1), 100));
  return rows.map((r) => ({
    rank: num(r.rank),
    backer_id: r.backerId,
    display_name: r.displayName,
    avatar_url: r.avatarUrl,
    total_amount_cents: num(r.totalCents),
    first_pledged_at: iso(r.earliestAt) ?? "",
    is_founder: r.isFounder === true,
    named_backer_total: num(r.namedTotal),
  }));
}

export async function getNominationPagePledging(
  db: Db,
  { podcastSlug, nomineeSlug, limit = 10 }: { podcastSlug: string; nomineeSlug: string; limit?: number },
): Promise<{ pledge_enabled: boolean; podcast_id: string | null; nominee_profile_id: string | null; board: PledgeLeaderboardRow[] }> {
  // The two slugs in one round trip (each lookup is its own query).
  const [[podcast], [nominee]] = await Promise.all([
    db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, nomineeSlug)).limit(1),
  ]);
  if (!podcast) return { pledge_enabled: false, podcast_id: null, nominee_profile_id: null, board: [] };
  const nomineeProfileId = nominee?.id ?? null;
  const enabled = await isNominationPledgeEnabled(db, { podcastId: podcast.id, nomineeProfileId });
  if (!enabled || !nomineeProfileId) return { pledge_enabled: enabled, podcast_id: podcast.id, nominee_profile_id: nomineeProfileId, board: [] };
  return {
    pledge_enabled: true,
    podcast_id: podcast.id,
    nominee_profile_id: nomineeProfileId,
    board: await getPledgeLeaderboard(db, { podcastId: podcast.id, nomineeProfileId, limit }),
  };
}

export async function getPublicPledgeStats(db: Db, { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string }): Promise<PledgeStats> {
  const [row] = await db
    .select({
      stats: sql<PledgeStats>`json_build_object(
        'total_amount_cents', coalesce(sum(${pp.totalAmountCents}), 0)::bigint,
        'pledge_count', count(*)::bigint,
        'unique_backers', count(distinct ${pp.backerId})::bigint,
        'private_backer_count', (count(distinct ${pp.backerId}) filter (where ${pp.isPublic} is false))::bigint)`.as("stats"),
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), countsPublicly(), eq(pp.nomineeProfileId, nomineeProfileId)));
  const stats = row?.stats;
  return {
    total_amount_cents: num(stats?.total_amount_cents),
    pledge_count: num(stats?.pledge_count),
    unique_backers: num(stats?.unique_backers),
    private_backer_count: num(stats?.private_backer_count),
  };
}

export async function getPledgeTotalsByCause(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string },
): Promise<{ organization_id: string; total_amount_cents: number; unique_backers: number }[]> {
  const rows = await db
    .select({
      organizationId: pp.recipientOrganizationId,
      total: sql<string>`coalesce(sum(${pp.totalAmountCents}), 0)::bigint`,
      backers: sql<string>`count(distinct ${pp.backerId})::bigint`,
    })
    .from(pp)
    .where(and(eq(pp.podcastId, podcastId), eq(pp.nomineeProfileId, nomineeProfileId), isNotNull(pp.recipientOrganizationId), countsPublicly()))
    .groupBy(pp.recipientOrganizationId);
  return rows.map((r) => ({ organization_id: r.organizationId as string, total_amount_cents: num(r.total), unique_backers: num(r.backers) }));
}

export async function listPublicPledgeActivity(
  db: Db,
  { limit = 10, podcastId, nomineeProfileId }: { limit?: number | null; podcastId?: string | null; nomineeProfileId?: string | null } = {},
): Promise<Record<string, unknown>[]> {
  const backer = alias(profiles, "backer");
  const nominee = alias(profiles, "nom");
  const rows = await db
    .select({
      pledgeId: pp.id,
      backerId: pp.backerId,
      displayName: backerName(backer, pp.customerName),
      avatarUrl: backer.imageUrl,
      total: pp.totalAmountCents,
      createdAt: pp.createdAt,
      podcastId: pp.podcastId,
      podcastName: podcasts.name,
      podcastSlug: podcasts.slug,
      nomineeProfileId: pp.nomineeProfileId,
      nomineeName: sql<string | null>`coalesce(nullif(trim(concat_ws(' ', ${nominee.firstName}, ${nominee.lastName})), ''), nullif(trim(${nominee.username}), ''), ${nominee.xHandle})`,
      nomineeSlug: nominee.slug,
      nomineeXHandle: nominee.xHandle,
    })
    .from(pp)
    .leftJoin(backer, eq(backer.id, pp.backerId))
    .leftJoin(nominee, eq(nominee.id, pp.nomineeProfileId))
    .leftJoin(podcasts, eq(podcasts.id, pp.podcastId))
    .where(and(onLeaderboard(), podcastId ? eq(pp.podcastId, podcastId) : undefined, nomineeScope(nomineeProfileId)))
    .orderBy(desc(pp.createdAt))
    .limit(Math.min(Math.max(limit ?? 10, 1), 50));
  return rows.map((r) => ({
    pledge_id: r.pledgeId,
    backer_id: r.backerId,
    display_name: r.displayName,
    avatar_url: r.avatarUrl,
    total_amount_cents: num(r.total),
    created_at: iso(r.createdAt),
    podcast_id: r.podcastId,
    podcast_name: r.podcastName,
    podcast_slug: r.podcastSlug,
    nominee_profile_id: r.nomineeProfileId,
    nominee_name: r.nomineeName,
    nominee_slug: r.nomineeSlug,
    nominee_x_handle: r.nomineeXHandle,
  }));
}

function nominee(nomineeProfileId: string | null | undefined): SQL | undefined {
  return nomineeProfileId ? eq(nb.nomineeProfileId, nomineeProfileId) : undefined;
}

async function getViewerBoostTotal(
  db: Db,
  { podcastId, nomineeProfileId, profileId }: { podcastId: string; nomineeProfileId: string; profileId: string },
): Promise<{ my_amount_cents: number; my_boost_count: number; my_last_paid_at: string | null }> {
  const scope = nominee(nomineeProfileId);
  if (!scope) return { my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };
  const [row] = await db
    .select({ count: sql<string>`count(*)::bigint`, total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint`, last: sql<string | null>`max(${nb.paidAt})` })
    .from(nb)
    .where(and(eq(nb.podcastId, podcastId), eq(nb.status, "paid"), eq(nb.profileId, profileId), scope));
  return { my_amount_cents: num(row?.total), my_boost_count: num(row?.count), my_last_paid_at: iso(row?.last) };
}

const NO_BOOSTS = { boost_count: 0, total_amount_cents: 0, boosts: [], my_amount_cents: 0, my_boost_count: 0, my_last_paid_at: null };

export async function getNominationPageBoosting(
  db: Db,
  { podcastSlug, nomineeSlug, limit = 10, viewerProfileId }: { podcastSlug: string; nomineeSlug: string; limit?: number | null; viewerProfileId?: string | null },
): Promise<Record<string, unknown>> {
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
