// FROZEN ORACLE (2026-10-20): the viewer reads before the one-statement viewer bundle, kept only so the
// parity tests (nominationViewer.pglite.ts, nominationLiveParity.pglite.ts) prove the bundle returns the same bytes. Never import it from app code.
import { and, asc, count, desc, eq, gt, isNotNull, or, sql } from "drizzle-orm";
import { nominationBoosts as nb, nominationFavorites, nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFlag, resolvePageIds, sqlNamedColumns } from "@/services/nominations/pageShared";
import type { JsonRow, NominationPair, NominationSubject } from "@/services/nominations/types";

export interface NominationPageViewerBundle {
  signature: JsonRow | null;
  profile: JsonRow | null;
  signer_stats: JsonRow | null;
  invite_code: string | null;
}

const MILESTONES = [100, 250, 500, 1000, 2500, 5000, 10000];

/**
 * The signed-in viewer's own rows on one nomination (`get_nomination_page_viewer`, ported): their
 * signature (by profile first, then by address), their profile with its names backfilled from
 * their latest signature, and their signer stats. `profileId` / `email` MUST be server-verified.
 * Null when neither is given or either slug is unknown.
 */
export async function getNominationPageViewer(
  db: Db,
  query: NominationPair & { profileId: string | null; email: string | null },
): Promise<NominationPageViewerBundle | null> {
  if (!query.profileId && !query.email) return null;
  const email = query.email ? query.email.toLowerCase() : null;
  const ids = await resolvePageIds(db, query);
  if (!ids) return null;
  const subject = { podcastId: ids.podcastId, nomineeProfileId: ids.nomineeId };

  const [signature, profile] = await Promise.all([
    ownSignature(db, subject, query.profileId, email),
    query.profileId ? backfilledProfile(db, query.profileId, email) : null,
  ]);
  const invite = typeof signature?.invite_code === "string" ? signature.invite_code : null;
  const stats = invite && email ? await signerStats(db, subject, email) : null;

  return { signature, profile, signer_stats: stats, invite_code: invite };
}

/** The viewer's signature on the pair: a `signer_id` match first, then the oldest by address. */
async function ownSignature(db: Db, subject: NominationSubject, profileId: string | null, email: string | null) {
  const byProfile = profileId ? eq(ns.signerId, profileId) : sql`false`;
  const byEmail = email ? sql`lower(${ns.email}) = ${email}` : sql`false`;
  const rows = await db
    .select(sqlNamedColumns(ns))
    .from(ns)
    .where(and(eq(ns.podcastId, subject.podcastId), eq(ns.nomineeProfileId, subject.nomineeProfileId), or(byProfile, byEmail)))
    .orderBy(desc(sql`coalesce(${byProfile}, false)`), asc(ns.createdAt))
    .limit(1);
  return (rows[0] as JsonRow | undefined) ?? null;
}

/** The viewer's profile; a missing name is filled from their latest named signature. */
async function backfilledProfile(db: Db, profileId: string, email: string | null) {
  const [profile] = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      slug: profiles.slug,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      image_url: profiles.imageUrl,
      x_handle: profiles.xHandle,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!profile) return null;
  if (!email || (profile.first_name != null && profile.last_name != null)) return profile;
  const [latest] = await db
    .select({ first: ns.firstName, last: ns.lastName })
    .from(ns)
    .where(and(sql`lower(${ns.email}) = ${email}`, or(isNotNull(ns.firstName), isNotNull(ns.lastName))))
    .orderBy(desc(ns.createdAt))
    .limit(1);
  if (!latest) return profile;
  return { ...profile, first_name: profile.first_name ?? latest.first, last_name: profile.last_name ?? latest.last };
}

/**
 * `get_nomination_signer_stats` for the pair: the signature under this exact address, the pair's
 * total, how many signed after it, how many signatures it referred, and the next milestone.
 */
async function signerStats(db: Db, subject: NominationSubject, email: string): Promise<JsonRow | null> {
  const pair = and(eq(ns.podcastId, subject.podcastId), eq(ns.nomineeProfileId, subject.nomineeProfileId));
  const [own] = await db
    .select({ id: ns.id, number: ns.signatureNumber, invite: ns.inviteCode, createdAt: ns.createdAt })
    .from(ns)
    .where(and(pair, eq(ns.email, email)))
    .orderBy(asc(ns.createdAt))
    .limit(1);
  if (!own) return null;
  const [totalRows, sinceRows, referred] = await Promise.all([
    db.select({ n: count() }).from(ns).where(pair),
    own.createdAt ? db.select({ n: count() }).from(ns).where(and(pair, gt(ns.createdAt, own.createdAt))) : [{ n: 0 }],
    db.select({ n: count() }).from(ns).where(eq(ns.referrerCode, own.invite)),
  ]);
  const total = Number(totalRows[0]?.n ?? 0);
  const next = MILESTONES.find((m) => m > total) ?? null;
  return {
    signature_id: own.id,
    signature_number: own.number,
    total_signatures: total,
    signatures_since_you: Number(sinceRows[0]?.n ?? 0),
    invite_code: own.invite,
    share_views: Number(referred[0]?.n ?? 0),
    signed_at: own.createdAt,
    next_milestone: next,
    signatures_to_milestone: next == null ? null : next - total,
  };
}

/**
 * The page's `loadViewerBoostCents` (`getNominationPageBoosting` with `limit: 0` and the viewer):
 * the show's `boost_enabled` (on unless a JSON false), the nominee by slug, then the viewer's paid cents.
 */
export async function oldViewerBoostCents(db: Db, { podcastSlug, nomineeSlug, profileId }: { podcastSlug: string; nomineeSlug: string; profileId: string }): Promise<number> {
  const [[podcast], [person]] = await Promise.all([
    db.select({ id: podcasts.id, config: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.slug, podcastSlug)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.slug, nomineeSlug)).limit(1),
  ]);
  if (!podcast || !person) return 0;
  if ((jsonFlag((podcast.config as { boost_enabled?: unknown } | null)?.boost_enabled) ?? true) === false) return 0;
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${nb.amountCents}), 0)::bigint` })
    .from(nb)
    .where(and(eq(nb.podcastId, podcast.id), eq(nb.status, "paid"), eq(nb.profileId, profileId), eq(nb.nomineeProfileId, person.id)));
  return Number(row?.total ?? 0) || 0;
}

/** The page's `loadViewerFavorite` (`isNominationFavorite`). */
export async function oldViewerFavorite(db: Db, { profileId, podcastId, nomineeProfileId }: { profileId: string; podcastId: string; nomineeProfileId: string }): Promise<boolean> {
  const [row] = await db
    .select()
    .from(nominationFavorites)
    .where(and(eq(nominationFavorites.profileId, profileId), eq(nominationFavorites.podcastId, podcastId), eq(nominationFavorites.nomineeProfileId, nomineeProfileId)))
    .limit(1);
  return Boolean(row);
}
