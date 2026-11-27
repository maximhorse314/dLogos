import { and, eq } from "drizzle-orm";
import { podcastNominationMetadata as meta, podcasts } from "@/db/schema";
import type { Db } from "@/db/client";
import { effectivePledgeEnabled, parsePledgeOverride, showPledgeSetting, type NominationPledgeOverride, type NominationPledging } from "@/lib/pledging/pledgeSwitch";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { nominationPledgeEnabled, resolvePageIds } from "@/services/nominations/pageShared";

/**
 * THE PLEDGING SWITCHES' READS (the rule itself is `lib/pledging/pledgeSwitch.ts`, pure). Each
 * read throws when it fails, so a caller can never mistake a failed read for "use the show": an
 * admin who turned one nomination off must not see it take a pledge because a read failed.
 */

/** A nomination's own override; null for a podcast-level target or a nomination with no metadata row. */
export async function readPledgeOverride(db: Db, podcastId: string, nomineeProfileId: string | null | undefined): Promise<NominationPledgeOverride> {
  if (!nomineeProfileId) return null;
  const [row] = await db
    .select({ pledgeEnabled: meta.pledgeEnabled })
    .from(meta)
    .where(and(eq(meta.podcastId, podcastId), eq(meta.nomineeProfileId, nomineeProfileId)))
    .limit(1);
  return parsePledgeOverride(row?.pledgeEnabled);
}

/** Both switches and the answer, for one nomination (the Admin Hub's overview). */
export async function readNominationPledging(db: Db, podcastId: string, nomineeProfileId: string | null | undefined): Promise<NominationPledging> {
  const [showRows, override, gating] = await Promise.all([
    db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1),
    readPledgeOverride(db, podcastId, nomineeProfileId),
    getPledgeGating(db),
  ]);
  const setting = showPledgeSetting(showRows[0]?.pageConfig, gating.enabledByDefault);
  return { show: setting.enabled, showIsDefault: setting.isDefault, override, effective: effectivePledgeEnabled(setting.enabled, override) };
}

/** Does the nomination at these slugs take new pledges? False when either slug is unknown. */
export async function isNominationPledgeEnabledBySlug(db: Db, pair: { podcastSlug: string; nomineeSlug: string }): Promise<boolean> {
  const ids = await resolvePageIds(db, pair);
  return ids ? nominationPledgeEnabled(ids.pledgeOverride, ids.podcastConfig, ids.pledgeDefaultOn) : false;
}

/** A show's configured pledge ladder (`podcasts.page_config.pledge_amounts`), or null when it set none. */
export async function readPledgeAmounts(db: Db, podcastId: string): Promise<number[] | null> {
  const [row] = await db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1);
  const amounts = (row?.pageConfig as { pledge_amounts?: unknown } | null)?.pledge_amounts;
  return Array.isArray(amounts) ? amounts.filter((n): n is number => typeof n === "number") : null;
}
