import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts as nc, nominationSignatures as ns, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { catalystInvitePath, catalystPath } from "@/lib/catalysts/paths";
import { newRefCode } from "@/lib/catalysts/refCode";
import { countSignatures, inPair, iso } from "./db";
import { PERSON_COLUMNS, personOf } from "./profiles";
import type { AdminCatalystRow } from "./types";

/**
 * Ops' side of a nomination's catalysts, for the Admin Hub: who is invited or
 * championing, what each brought, and the two hand actions: mark claimed (the person
 * said yes somewhere we cannot verify, so ops vouch for it) and remove (a removal
 * request, or a mistake; the row goes, with its rally code).
 */

export async function listCatalystInvites(
  db: Db,
  { podcastId, nomineeProfileId }: { podcastId: string; nomineeProfileId: string },
): Promise<{ catalysts: AdminCatalystRow[] }> {
  const [all, [podcast], [nominee]] = await Promise.all([
    db
      .select({
        id: nc.id,
        catalystProfileId: nc.catalystProfileId,
        invitedAt: nc.invitedAt,
        claimedAt: nc.claimedAt,
        claimSource: nc.claimSource,
        supported: nc.supported,
        refCode: nc.refCode,
        supportProofUrl: nc.supportProofUrl,
        supportQuote: nc.supportQuote,
        supportPostedAt: nc.supportPostedAt,
      })
      .from(nc)
      .where(and(eq(nc.podcastId, podcastId), eq(nc.nomineeProfileId, nomineeProfileId)))
      .orderBy(desc(nc.createdAt)),
    db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
    db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.id, nomineeProfileId)).limit(1),
  ]);
  // The invite links name the nomination, so ops can swap the handle in one (lib/catalysts/paths.ts).
  const nomination = podcast?.slug && nominee?.slug ? { podcastSlug: podcast.slug, guestSlug: nominee.slug } : null;
  // Invited or championing only; researched-only rows are managed in Key Catalysts.
  const rows = all.filter((r) => r.invitedAt || r.supported);
  const profileIds = rows.map((r) => r.catalystProfileId).filter((id): id is string => !!id);
  const people = new Map(
    (profileIds.length ? await db.select(PERSON_COLUMNS).from(profiles).where(inArray(profiles.id, profileIds)) : []).map((p) => [p.id, personOf(p)]),
  );

  const pair = inPair(podcastId, nomineeProfileId);
  const catalysts: AdminCatalystRow[] = [];
  for (const row of rows) {
    const person = row.catalystProfileId ? people.get(row.catalystProfileId) : undefined;
    if (!person) continue;
    let broughtCount = 0;
    if (row.refCode) {
      const withCode = and(pair, eq(ns.referrerCode, row.refCode));
      const [every, own] = await Promise.all([countSignatures(db, withCode), countSignatures(db, and(withCode, eq(ns.signerId, person.profileId)))]);
      broughtCount = Math.max(0, every - own);
    }
    const identity = { x_handle: person.handle, slug: person.slug };
    catalysts.push({
      catalystId: row.id,
      person,
      post: row.supportProofUrl && row.supportQuote ? { url: row.supportProofUrl, text: row.supportQuote, postedAt: iso(row.supportPostedAt) } : null,
      invitedAt: iso(row.invitedAt),
      claimedAt: iso(row.claimedAt),
      claimSource: row.claimSource === "x" || row.claimSource === "admin" ? row.claimSource : null,
      champion: !!row.supported,
      refCode: row.refCode,
      broughtCount,
      pagePath: catalystPath(identity),
      invitePath: row.invitedAt ? catalystInvitePath(identity, nomination) : null,
    });
  }
  return { catalysts };
}

/** Ops vouch for a claim (the person said yes somewhere we cannot verify), or take it back. */
export async function setCatalystClaimed(
  db: Db,
  { catalystId, claimed, now = () => new Date() }: { catalystId: string; claimed: boolean; now?: () => Date },
): Promise<{ catalystId: string; claimed: boolean; already: boolean }> {
  const [row] = await db.select({ id: nc.id, refCode: nc.refCode, claimedAt: nc.claimedAt }).from(nc).where(eq(nc.id, catalystId)).limit(1);
  if (!row) throw new AppError("catalyst_not_found");
  if (claimed && row.claimedAt) return { catalystId, claimed: true, already: true };
  await db
    .update(nc)
    .set(
      claimed
        ? { claimedAt: now().toISOString(), claimSource: "admin", supported: true, refCode: row.refCode ?? newRefCode() }
        : { claimedAt: null, claimSource: null, supported: false },
    )
    .where(eq(nc.id, catalystId));
  return { catalystId, claimed, already: false };
}

/** A removal request, or a mistake: the row goes, with its rally code. */
export async function removeCatalyst(db: Db, { catalystId }: { catalystId: string }): Promise<{ catalystId: string }> {
  await db.delete(nc).where(eq(nc.id, catalystId));
  return { catalystId };
}
