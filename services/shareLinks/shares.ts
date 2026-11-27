import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationShares, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";

import type { RecordedSharePlatform } from "@/lib/urlAliases/shareLink";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RecordShareInput {
  podcastId: string;
  /** The nominee's profile id or slug. */
  nominee: string;
  platform: RecordedSharePlatform;
  /** Who shared: the signed-in fan's profile, else the email they gave, else their analytics id. */
  sharer: { profileId: string | null; email: string | null; anonId: string | null };
}

export interface RecordedShare {
  /** False when it was already recorded (one row per sharer, nomination and platform) or cannot be. */
  isNew: boolean;
  shareId: string | null;
}

/**
 * A guest share, recorded durably (`nomination_shares`: the page's share count and referral
 * attribution). Identified by the nominee's profile; the row also carries their X handle because
 * the table requires one, so a nominee without X has no durable share row (`isNew: false`). A
 * repeat of the same sharer, nomination and platform is not a new row (the identity index).
 */
export async function recordShare(db: Db, input: RecordShareInput): Promise<RecordedShare> {
  const { sharer } = input;
  if (!sharer.profileId && !sharer.email && !sharer.anonId) throw new AppError("invalid_input", { details: { reason: "no_sharer" } });
  const nomineeWhere = UUID_RE.test(input.nominee) ? eq(profiles.id, input.nominee) : eq(profiles.slug, input.nominee.trim().toLowerCase());
  const [[podcast], [nominee]] = await Promise.all([
    db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.id, input.podcastId)).limit(1),
    db.select({ id: profiles.id, xHandle: profiles.xHandle }).from(profiles).where(nomineeWhere).limit(1),
  ]);
  if (!podcast || !nominee) throw new AppError("not_found");
  if (!nominee.xHandle) return { isNew: false, shareId: null };
  // A signed-in sharer is the profile alone: no anonymous fields beside it.
  const [row] = await db
    .insert(nominationShares)
    .values({
      podcastId: podcast.id,
      nomineeProfileId: nominee.id,
      xHandle: nominee.xHandle,
      sharerId: sharer.profileId,
      sharerEmail: sharer.profileId ? null : sharer.email,
      anonId: sharer.profileId ? null : sharer.anonId,
      platform: input.platform,
    })
    .onConflictDoNothing()
    .returning({ id: nominationShares.id });
  return { isNew: !!row, shareId: row?.id ?? null };
}
