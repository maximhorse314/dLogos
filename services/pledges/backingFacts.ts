import { and, desc, eq, inArray } from "drizzle-orm";
import { podcastPledges as pp, profiles, verifiedOrganizations } from "@/db/schema";
import type { Db } from "@/db/client";
import { organizationLogoUrl } from "@/lib/pledging/organizationLogo";

/**
 * WHAT A SHARE CARD MAY CLAIM ABOUT A PLEDGE, read from the ROW (never the URL): the nominate flow's
 * Rally deck. Scoped to the pair and to the backer; only a confirmed pledge stands behind a card.
 */

export interface BackingFactRow {
  amountCents: number;
  organizationName: string | null;
  organizationLogoUrl: string | null;
  /** The name the card prints ("First L."), or null when the backer chose not to be named. */
  backerName: string | null;
  /** The backer's own profile photo, only for a backer who is named. */
  backerImageUrl: string | null;
}

/** "First L." from a payment name, or null. */
function publicName(fullName: string | null | undefined): string | null {
  const [first, ...rest] = (fullName ?? "").trim().split(/\s+/);
  if (!first) return null;
  const initial = rest.join(" ").charAt(0);
  return initial ? `${first} ${initial}.` : first;
}

/** The conditional states in which a confirmed pledge still stands (`pledge_counts_publicly`'s membership). */
const STANDING_CONDITIONAL_STATUSES = ["active", "scheduled_for_charge", "charging", "charged", "failed"];

const FACT = {
  totalAmountCents: pp.totalAmountCents,
  organizationName: pp.recipientOrganizationNameSnapshot,
  organizationId: pp.recipientOrganizationId,
  backerId: pp.backerId,
  isPublic: pp.isPublic,
  customerName: pp.customerName,
  status: pp.status,
};

async function factOf(db: Db, row: { totalAmountCents: number; organizationName: string | null; organizationId: string | null; backerId: string | null; isPublic: boolean; customerName: string | null; status: string } | undefined): Promise<BackingFactRow | null> {
  if (!row || row.status !== "confirmed") return null;
  const named = row.isPublic ? publicName(row.customerName) : null;
  const [org, backer] = await Promise.all([
    row.organizationId ? db.select({ imageUrl: verifiedOrganizations.imageUrl }).from(verifiedOrganizations).where(eq(verifiedOrganizations.id, row.organizationId)).limit(1) : Promise.resolve([]),
    named && row.backerId ? db.select({ imageUrl: profiles.imageUrl }).from(profiles).where(eq(profiles.id, row.backerId)).limit(1) : Promise.resolve([]),
  ]);
  const backerImage = backer[0]?.imageUrl;
  return {
    amountCents: row.totalAmountCents,
    organizationName: row.organizationName,
    organizationLogoUrl: organizationLogoUrl(org[0]?.imageUrl),
    backerName: named,
    backerImageUrl: typeof backerImage === "string" && backerImage.trim() ? backerImage : null,
  };
}

/** The backer's own pledge by id on the pair (`?pl=` after paying); a private pledge's card still shows to its backer. */
export async function getBackerPledgeFact(db: Db, input: { pledgeId: string; backerId: string; podcastId: string; nomineeProfileId: string }): Promise<BackingFactRow | null> {
  const [row] = await db
    .select(FACT)
    .from(pp)
    .where(and(eq(pp.id, input.pledgeId), eq(pp.backerId, input.backerId), eq(pp.podcastId, input.podcastId), eq(pp.nomineeProfileId, input.nomineeProfileId)))
    .limit(1);
  return factOf(db, row);
}

/**
 * The viewer's standing PUBLIC pledge on the pair, newest first, for a deck opened without a pledge
 * id. Public only: the caller's `backerId` comes from the identity cookie, which is never proof for
 * money, so this may return only what the public board already shows.
 */
export async function getStandingPublicPledgeFact(db: Db, input: { backerId: string; podcastId: string; nomineeProfileId: string }): Promise<BackingFactRow | null> {
  const [row] = await db
    .select(FACT)
    .from(pp)
    .where(
      and(
        eq(pp.podcastId, input.podcastId),
        eq(pp.nomineeProfileId, input.nomineeProfileId),
        eq(pp.backerId, input.backerId),
        eq(pp.isPublic, true),
        eq(pp.status, "confirmed"),
        inArray(pp.conditionalStatus, STANDING_CONDITIONAL_STATUSES),
      ),
    )
    .orderBy(desc(pp.createdAt))
    .limit(1);
  return factOf(db, row);
}
