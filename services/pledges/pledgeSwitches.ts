import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { podcastNominationMetadata as meta, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { effectivePledgeEnabled, parsePledgeOverride, showPledgeEnabled, type NominationPledgeOverride, type PledgeSwitchList, type PledgeSwitchNomination } from "@/lib/pledging/pledgeSwitch";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import { pledgeRefusal } from "./refusal";
import { pgErrorCode } from "./rows";

/**
 * WHERE PLEDGING IS ON. Two switches (lib/pledging/pledgeSwitch.ts): the show's,
 * `podcasts.page_config.pledge_enabled`, and a nomination's own override,
 * `podcast_nomination_metadata.pledge_enabled` (NULL = use the show).
 *
 * `setNominationPledgeOverride` writes the NOMINATION override only: the show's switch keeps its one
 * writer, the page_layout Manage section. `listPledgeSwitches` lists the shows with the switch on and
 * every nomination with an override (the /admin Pledges pane). Callers are admin-gated. Off stops
 * new pledges; nothing here touches a pledge already made.
 */

const PatchSchema = z
  .object({
    podcast_id: z.string().uuid(),
    nominee_profile_id: z.string().uuid(),
    /** true / false override the show; null goes back to the show's switch. */
    pledge_enabled: z.boolean().nullable(),
  })
  .strict();

/** Generous: today's real counts are a handful. A list that hits it says so. */
export const PLEDGE_SWITCH_LIST_LIMIT = 500;

function personName(row: { firstName: string | null; lastName: string | null; username: string | null } | undefined): string | null {
  if (!row) return null;
  return [row.firstName, row.lastName].filter(Boolean).join(" ").trim() || row.username || null;
}

export async function listPledgeSwitches(db: Db): Promise<PledgeSwitchList> {
  const [showRows, overrideRows] = await Promise.all([
    db
      .select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, imageUrl: podcasts.imageUrl })
      .from(podcasts)
      .where(sql`${podcasts.pageConfig} ->> 'pledge_enabled' = 'true'`)
      .orderBy(asc(podcasts.name))
      .limit(PLEDGE_SWITCH_LIST_LIMIT),
    db.select({ podcastId: meta.podcastId, nomineeProfileId: meta.nomineeProfileId, pledgeEnabled: meta.pledgeEnabled }).from(meta).where(isNotNull(meta.pledgeEnabled)).limit(PLEDGE_SWITCH_LIST_LIMIT),
  ]);
  const overrides = overrideRows.filter((row) => row.nomineeProfileId && parsePledgeOverride(row.pledgeEnabled) !== null);
  const podcastIds = Array.from(new Set(overrides.map((row) => row.podcastId)));
  const nomineeIds = Array.from(new Set(overrides.map((row) => row.nomineeProfileId as string)));
  const [podcastRows, profileRows, gating] = await Promise.all([
    podcastIds.length ? db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, imageUrl: podcasts.imageUrl, pageConfig: podcasts.pageConfig }).from(podcasts).where(inArray(podcasts.id, podcastIds)) : Promise.resolve([]),
    nomineeIds.length
      ? db.select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username, slug: profiles.slug, imageUrl: profiles.imageUrl }).from(profiles).where(inArray(profiles.id, nomineeIds))
      : Promise.resolve([]),
    // A show with no switch of its own follows `pledge_enabled_by_default`.
    getPledgeGating(db),
  ]);
  const podcastById = new Map(podcastRows.map((row) => [row.id, row]));
  const profileById = new Map(profileRows.map((row) => [row.id, row]));

  const nominations = overrides.map((row): PledgeSwitchNomination => {
    const podcast = podcastById.get(row.podcastId);
    const profile = profileById.get(row.nomineeProfileId as string);
    const override = parsePledgeOverride(row.pledgeEnabled) as boolean;
    const show = showPledgeEnabled(podcast?.pageConfig, gating.enabledByDefault);
    return {
      podcast_id: row.podcastId,
      podcast_name: podcast?.name ?? null,
      podcast_slug: podcast?.slug ?? null,
      podcast_image_url: podcast?.imageUrl ?? null,
      nominee_profile_id: row.nomineeProfileId as string,
      nominee_name: personName(profile),
      nominee_slug: profile?.slug ?? null,
      nominee_image_url: profile?.imageUrl ?? null,
      override,
      show_pledge_enabled: show,
      effective: effectivePledgeEnabled(show, override),
    };
  });
  nominations.sort((a, b) => `${a.podcast_name ?? ""} ${a.nominee_name ?? ""}`.localeCompare(`${b.podcast_name ?? ""} ${b.nominee_name ?? ""}`));

  return {
    shows: showRows.map((row) => ({ podcast_id: row.id, name: row.name ?? null, slug: row.slug ?? null, image_url: row.imageUrl ?? null })),
    nominations,
    truncated: showRows.length >= PLEDGE_SWITCH_LIST_LIMIT || overrideRows.length >= PLEDGE_SWITCH_LIST_LIMIT,
  };
}

/**
 * Set a nomination's own switch: true / false override the show; null clears it back to the show
 * (an update, not an upsert: a pair with no metadata row already follows the show). An unknown
 * nomination is `pledge_nomination_not_found` (the metadata row's foreign key).
 */
export async function setNominationPledgeOverride(db: Db, raw: unknown): Promise<{ pledge_enabled: NominationPledgeOverride }> {
  const parsed = PatchSchema.safeParse(raw);
  if (!parsed.success) throw pledgeRefusal("invalid_input");
  const { podcast_id: podcastId, nominee_profile_id: nomineeProfileId, pledge_enabled: pledgeEnabled } = parsed.data;
  try {
    if (pledgeEnabled === null) {
      await db.update(meta).set({ pledgeEnabled: null }).where(and(eq(meta.podcastId, podcastId), eq(meta.nomineeProfileId, nomineeProfileId)));
    } else {
      await db
        .insert(meta)
        .values({ podcastId, nomineeProfileId, pledgeEnabled })
        .onConflictDoUpdate({ target: [meta.podcastId, meta.nomineeProfileId], set: { pledgeEnabled } });
    }
  } catch (error) {
    if (pgErrorCode(error) === "23503") throw pledgeRefusal("pledge_nomination_not_found");
    throw error;
  }
  return { pledge_enabled: pledgeEnabled };
}
