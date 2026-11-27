import { eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";

/**
 * WHAT A NEW VOTE TELLS THE TEAM AND THE FANS (the `vote.recorded` side effect, run by ops-runner):
 * each signature by id, with its show, its nominee (by profile id), its signer's Supabase user, the
 * referrer's name, its place on the pair (`rank`: the signatures on the pair up to and including this
 * one, in signature-number order, as the old trigger's post-insert count saw it) and the pair's total
 * now. One statement; the pair counts run once per pair (a window), so a 5,000-row import stays one
 * scan of each pair. Ordered by pair, then rank.
 */
export interface VoteNotice {
  signatureId: string;
  podcastId: string;
  nomineeProfileId: string;
  podcast: { name: string | null; slug: string | null };
  nominee: { slug: string | null; firstName: string | null; lastName: string | null; xHandle: string | null };
  signer: { profileId: string | null; authUserId: string | null; firstName: string | null; lastName: string | null; displayName: string | null; email: string | null; isPublic: boolean };
  comment: string | null;
  inviteCode: string | null;
  referrerCode: string | null;
  referrerName: string | null;
  signatureNumber: number | null;
  createdAt: string | null;
  source: string | null;
  rank: number;
  pairTotal: number;
}

export async function getVoteNotices(db: Db, { signatureIds }: { signatureIds: readonly string[] }): Promise<VoteNotice[]> {
  if (signatureIds.length === 0) return [];
  const ids = Array.from(new Set(signatureIds));
  const pairs = db.select({ podcastId: ns.podcastId, nomineeProfileId: ns.nomineeProfileId }).from(ns).where(inArray(ns.id, ids));
  // Every signature on the asked pairs, ranked; legacy rows without a number come first (they are older).
  const ranked = db.$with("ranked").as(
    db
      .select({
        id: ns.id,
        rank: sql<number>`row_number() over (partition by ${ns.podcastId}, ${ns.nomineeProfileId} order by ${ns.signatureNumber} nulls first, ${ns.createdAt}, ${ns.id})::int`.as("rank"),
        total: sql<number>`count(*) over (partition by ${ns.podcastId}, ${ns.nomineeProfileId})::int`.as("total"),
      })
      .from(ns)
      .where(sql`(${ns.podcastId}, ${ns.nomineeProfileId}) in (${pairs})`),
  );
  const s = alias(ns, "s");
  const nominee = alias(profiles, "nominee");
  const signer = alias(profiles, "signer");
  const referrer = alias(ns, "referrer");
  const rows = await db
    .with(ranked)
    .select({
      signatureId: s.id,
      podcastId: s.podcastId,
      nomineeProfileId: s.nomineeProfileId,
      podcastName: podcasts.name,
      podcastSlug: podcasts.slug,
      nomineeSlug: nominee.slug,
      nomineeFirstName: nominee.firstName,
      nomineeLastName: nominee.lastName,
      nomineeXHandle: nominee.xHandle,
      signerId: s.signerId,
      signerAuthId: signer.supabaseUserId,
      firstName: s.firstName,
      lastName: s.lastName,
      displayName: s.displayName,
      email: s.email,
      isPublic: s.isPublic,
      comment: s.comment,
      inviteCode: s.inviteCode,
      referrerCode: s.referrerCode,
      referrerName: sql<string | null>`(${db
        .select({ name: sql`nullif(trim(concat(${referrer.firstName}, ' ', ${referrer.lastName})), '')` })
        .from(referrer)
        .where(eq(referrer.inviteCode, s.referrerCode))
        .limit(1)})`,
      signatureNumber: s.signatureNumber,
      createdAt: s.createdAt,
      source: s.source,
      rank: ranked.rank,
      total: ranked.total,
    })
    .from(s)
    .innerJoin(ranked, eq(ranked.id, s.id))
    .leftJoin(podcasts, eq(podcasts.id, s.podcastId))
    .leftJoin(nominee, eq(nominee.id, s.nomineeProfileId))
    .leftJoin(signer, eq(signer.id, s.signerId))
    .where(inArray(s.id, ids))
    .orderBy(s.podcastId, s.nomineeProfileId, ranked.rank);
  return rows.map((r) => ({
    signatureId: r.signatureId,
    podcastId: r.podcastId,
    nomineeProfileId: r.nomineeProfileId,
    podcast: { name: r.podcastName ?? null, slug: r.podcastSlug ?? null },
    nominee: { slug: r.nomineeSlug ?? null, firstName: r.nomineeFirstName ?? null, lastName: r.nomineeLastName ?? null, xHandle: r.nomineeXHandle ?? null },
    signer: { profileId: r.signerId, authUserId: r.signerAuthId ?? null, firstName: r.firstName, lastName: r.lastName, displayName: r.displayName, email: r.email, isPublic: r.isPublic ?? true },
    comment: r.comment?.trim() ? r.comment : null,
    inviteCode: r.inviteCode,
    referrerCode: r.referrerCode,
    referrerName: r.referrerName ?? null,
    signatureNumber: r.signatureNumber,
    createdAt: r.createdAt,
    source: r.source,
    rank: Number(r.rank),
    pairTotal: Number(r.total),
  }));
}
