import { and, asc, count, desc, eq, gt, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nominationSignatures as ns, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonOne, oneRow, runBundle } from "@/db/bundle";
import { viewerBoostTotalQuery } from "@/services/boosts/reads";
import { nominationFavoriteQuery } from "@/services/favorites/nominations";
import { sqlNamedColumns } from "./pageShared";
import { pairGateQuery, toPairGate, type PairGateRaw } from "./gate";
import { nominationKeys } from "./pairKeys";
import type { JsonRow, NominationKeys, NominationViewerBundle, NominationViewerQuery } from "./types";

const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000];

/**
 * THE VIEWER'S SIGNATURE (builder, one row `sig`, JSON): their row on the pair, a `signer_id` match
 * first, then the oldest under their address (any case). Every column, by its SQL name. The profile's
 * own row is an indexed lookup; the full rule (which filters the pair's rows by address) runs only
 * when that finds nothing (`coalesce` stops at the first), so a voted fan never pays for it.
 */
function ownSignatureQuery(db: Db, { podcastId, nomineeProfileId, profileId }: NominationKeys & { profileId: string | null }, email: string | null) {
  const pair = and(eq(ns.podcastId, podcastId), eq(ns.nomineeProfileId, nomineeProfileId));
  const byProfile = profileId ? eq(ns.signerId, profileId) : sql`false`;
  const byEmail = email ? sql`lower(${ns.email}) = ${email}` : sql`false`;
  const columns = jsonFields(sqlNamedColumns(ns));
  const tries = [
    ...(profileId ? [jsonOne(db.select(columns).from(ns).where(and(pair, byProfile)).orderBy(asc(ns.createdAt)).limit(1))] : []),
    jsonOne(db.select(columns).from(ns).where(and(pair, or(byProfile, byEmail))).orderBy(desc(sql`coalesce(${byProfile}, false)`), asc(ns.createdAt)).limit(1)),
  ];
  return db.select({ sig: sql`coalesce(${sql.join(tries, sql`, `)})`.as("sig") }).from(oneRow);
}

/**
 * THE VIEWER'S PROFILE (builder): their `profiles` row; a missing name is filled from their
 * latest named signature (any pair) under their address, which is read only when a name is missing.
 */
function backfilledProfileQuery(db: Db, profileId: string, email: string | null) {
  const latest = alias(ns, "latest");
  const named = db
    .select({ first: latest.firstName, last: latest.lastName })
    .from(latest)
    .where(
      and(
        sql`${email}::text is not null`,
        sql`(${profiles.firstName} is null or ${profiles.lastName} is null)`,
        sql`lower(${latest.email}) = ${email}`,
        sql`(${latest.firstName} is not null or ${latest.lastName} is not null)`,
      ),
    )
    .orderBy(desc(latest.createdAt))
    .limit(1)
    .as("named");
  return db
    .select(
      jsonFields({
        id: profiles.id,
        email: profiles.email,
        slug: profiles.slug,
        first_name: sql`coalesce(${profiles.firstName}, ${named.first})`,
        last_name: sql`coalesce(${profiles.lastName}, ${named.last})`,
        image_url: profiles.imageUrl,
        x_handle: profiles.xHandle,
      }),
    )
    .from(profiles)
    .leftJoinLateral(named, sql`true`)
    .where(eq(profiles.id, profileId))
    .limit(1);
}

/**
 * THE VIEWER'S SIGNER STATS (builder; `get_nomination_signer_stats`): the signature under this
 * exact address on the pair, the pair's total, how many signed after it and how many signatures its
 * invite code referred. Read only when their own signature (`own`, the bundle's CTE) has an invite code.
 */
function signerStatsQuery(db: Db, { podcastId, nomineeProfileId }: NominationKeys, email: string, own: SQLWrapper) {
  const mine = db
    .select({ id: ns.id, number: ns.signatureNumber, invite: ns.inviteCode, createdAt: ns.createdAt })
    .from(ns)
    .where(and(eq(ns.podcastId, podcastId), eq(ns.nomineeProfileId, nomineeProfileId), eq(ns.email, email), sql`exists (select 1 from ${own} o where o.sig->>'invite_code' is not null)`))
    .orderBy(asc(ns.createdAt))
    .limit(1)
    .as("mine");
  const c = alias(ns, "counted");
  const pair = and(eq(c.podcastId, podcastId), eq(c.nomineeProfileId, nomineeProfileId));
  return db
    .select(
      jsonFields({
        signature_id: mine.id,
        signature_number: mine.number,
        invite_code: mine.invite,
        signed_at: sql`${mine.createdAt}::text`,
        total: sql`${db.select({ n: count() }).from(c).where(pair)}`,
        since: sql`${db.select({ n: count() }).from(c).where(and(pair, gt(c.createdAt, mine.createdAt)))}`,
        referred: sql`${db.select({ n: count() }).from(c).where(eq(c.referrerCode, mine.invite))}`,
      }),
    )
    .from(mine);
}

/** The stats row as `get_nomination_signer_stats` returns it (the next milestone from the total). */
function toSignerStats(raw: Record<string, unknown> | null): JsonRow | null {
  if (!raw) return null;
  const total = Number(raw.total ?? 0);
  const next = MILESTONES.find((m) => m > total) ?? null;
  return {
    signature_id: raw.signature_id,
    signature_number: raw.signature_number,
    total_signatures: total,
    signatures_since_you: Number(raw.since ?? 0),
    invite_code: raw.invite_code,
    share_views: Number(raw.referred ?? 0),
    signed_at: raw.signed_at,
    next_milestone: next,
    signatures_to_milestone: next == null ? null : next - total,
  };
}

/**
 * THE VIEWER BUNDLE (viewer tier), ONE statement: everything the page's viewer holes render for the
 * signed-in viewer, by the pair's ids (from `core`): their signature (voted or not, their invite
 * code), their profile (names backfilled), their signer stats (voter #, since you, share views, the
 * next milestone), their paid boost cents (read only while the show takes boosts) and whether they
 * starred the pair. `profileId` / `email` MUST be server-verified. Never cached, never shared between
 * viewers. Null when neither is given.
 */
export async function getNominationViewer(db: Db, query: NominationViewerQuery): Promise<NominationViewerBundle | null> {
  const { profileId } = query;
  if (!profileId && !query.email) return null;
  const keys = nominationKeys(query.pair);
  const { podcastId, nomineeProfileId } = keys;
  const email = query.email ? query.email.toLowerCase() : null;
  const own = db.$with("own").as(ownSignatureQuery(db, { ...keys, profileId }, email));
  const columns: Record<string, SQL> = { signature: sql`(select o.sig from ${own} o)` };
  if (profileId) columns.profile = jsonOne(backfilledProfileQuery(db, profileId, email));
  if (email) columns.stats = jsonOne(signerStatsQuery(db, keys, email, own));
  if (profileId) {
    // The boost total shows only while the show takes boosts (its switch, read now in the same statement).
    columns.gate = jsonOne<PairGateRaw>(pairGateQuery(db, keys));
    columns.boost_cents = sql`(select b.total from ${viewerBoostTotalQuery(db, { podcastId, nomineeProfileId, profileId })} b)`;
    columns.favorited = sql`exists ${nominationFavoriteQuery(db, { profileId, podcastId, nomineeProfileId })}`;
  }
  const row: Record<string, unknown> = await runBundle(db, columns, [own]);
  if (!toPairGate(row.gate as PairGateRaw | null)?.moneyFlagGates.boosted) row.boost_cents = 0;
  const signature = (row.signature as JsonRow | null) ?? null;
  const invite = typeof signature?.invite_code === "string" ? signature.invite_code : null;
  return {
    signature,
    profile: (row.profile as JsonRow | null | undefined) ?? null,
    signer_stats: invite && email ? toSignerStats(row.stats as Record<string, unknown> | null) : null,
    invite_code: invite,
    boost_cents: Number(row.boost_cents ?? 0) || 0,
    favorited: row.favorited === true,
  };
}
