import { and, eq, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastNominationMetadata, podcasts, profiles } from "@/db/schema";
import { AppError, logEvent } from "@/lib/errors";
import type { HubEntityRef } from "@/schemas/adminHub";
import { ShareOverridesSchema } from "@/schemas/admin-ops/shareOverrides";
import { stripBlankOverrides, type ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";

/**
 * A page's persisted share overrides (`page_config.share_overrides`). `page_config` is ONE JSONB
 * column with several independent writers (layout, hero, pledge config, sections), so a save reads
 * the blob under a row lock and writes it back with `share_overrides` as the only key it touches:
 * a layout save and an image save can land in either order without losing each other.
 *
 * A blank value clears its key, and when nothing survives the strip the key is removed rather than
 * stored as `{}` (an empty object reads as "an override was set"). Redrawing the page's stored
 * images is the caller's side effect.
 */

type PageConfig = Record<string, unknown>;

/** Where a page's `page_config` lives: its row, and how to create one when it has none. */
interface ConfigRow {
  read: (db: Db, lock: boolean) => Promise<{ pageConfig: unknown } | undefined>;
  write: (db: Db, pageConfig: PageConfig, exists: boolean) => Promise<void>;
}

/** The first row, read under a row lock inside a save. */
async function first<R>(query: { for: (strength: "update") => PromiseLike<R[]> } & PromiseLike<R[]>, lock: boolean): Promise<R | undefined> {
  return (await (lock ? query.for("update") : query))[0];
}

const podcastRow = (podcastId: string): ConfigRow => ({
  read: (db, lock) => first(db.select({ pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1), lock),
  write: async (db, pageConfig) => {
    await db.update(podcasts).set({ pageConfig }).where(eq(podcasts.id, podcastId));
  },
});

const speakerRow = (profileId: string): ConfigRow => ({
  read: (db, lock) => first(db.select({ pageConfig: profiles.pageConfig }).from(profiles).where(eq(profiles.id, profileId)).limit(1), lock),
  write: async (db, pageConfig) => {
    await db.update(profiles).set({ pageConfig }).where(eq(profiles.id, profileId));
  },
});

const nominationRow = (podcastId: string, nomineeProfileId: string): ConfigRow => {
  const where: SQL = and(eq(podcastNominationMetadata.podcastId, podcastId), eq(podcastNominationMetadata.nomineeProfileId, nomineeProfileId))!;
  return {
    read: (db, lock) => first(db.select({ pageConfig: podcastNominationMetadata.pageConfig }).from(podcastNominationMetadata).where(where).limit(1), lock),
    // A nomination may have no metadata row yet; an override is the thing that creates it.
    write: async (db, pageConfig, exists) => {
      if (exists) await db.update(podcastNominationMetadata).set({ pageConfig }).where(where);
      else await db.insert(podcastNominationMetadata).values({ podcastId, nomineeProfileId, pageConfig });
    },
  };
};

/** The stored blob, with a `share_overrides` that no longer validates dropped (never written back out). */
function carried(pageConfig: unknown): PageConfig {
  if (!pageConfig || typeof pageConfig !== "object") return {};
  const next = { ...(pageConfig as PageConfig) };
  if (next.share_overrides !== undefined && !ShareOverridesSchema.safeParse(next.share_overrides).success) {
    logEvent("warn", "share overrides: the stored value did not validate; dropping it");
    delete next.share_overrides;
  }
  return next;
}

/** CORE: write a page's overrides into its `page_config`, in one transaction under the row's lock. */
async function saveShareOverrides(db: Db, row: ConfigRow, overrides: ShareOverrides, createIfMissing: boolean): Promise<{ share_overrides: ShareOverrides | null }> {
  const stripped = stripBlankOverrides(overrides);
  const hasAny = Object.keys(stripped).length > 0;
  await db.transaction(async (tx) => {
    const current = await row.read(tx as unknown as Db, true);
    if (!current && !createIfMissing) throw new AppError("not_found");
    const next = carried(current?.pageConfig);
    if (hasAny) next.share_overrides = stripped;
    else delete next.share_overrides;
    await row.write(tx as unknown as Db, next, !!current);
  });
  return { share_overrides: hasAny ? stripped : null };
}

/** A podcast page's overrides (`podcasts.page_config`). */
export function savePodcastShareOverrides(db: Db, input: { podcastId: string; overrides: ShareOverrides }) {
  return saveShareOverrides(db, podcastRow(input.podcastId), input.overrides, false);
}

/** A speaker page's overrides (`profiles.page_config`). */
export function saveSpeakerShareOverrides(db: Db, input: { profileId: string; overrides: ShareOverrides }) {
  return saveShareOverrides(db, speakerRow(input.profileId), input.overrides, false);
}

/** A nomination page's overrides (`podcast_nomination_metadata.page_config`, the row created when missing). */
export function saveNominationShareOverrides(db: Db, input: { podcastId: string; nomineeProfileId: string; overrides: ShareOverrides }) {
  return saveShareOverrides(db, nominationRow(input.podcastId, input.nomineeProfileId), input.overrides, true);
}

/** The table a hub page's `page_config` lives in (the hub names pages by ids). */
function rowOf(ref: HubEntityRef): ConfigRow {
  if (ref.kind === "podcast") return podcastRow(ref.podcastId!);
  if (ref.kind === "speaker") return speakerRow(ref.profileId!);
  return nominationRow(ref.podcastId!, ref.profileId!);
}

/**
 * A hub page's stored overrides. A missing page, row or override all answer null ("nobody set
 * one"). A driver error throws: answering null would show the admin an empty form over a real
 * stored block, and the next save would write that emptiness back.
 */
export async function readShareOverrides(db: Db, { ref }: { ref: HubEntityRef }): Promise<ShareOverrides | null> {
  const row = await rowOf(ref).read(db, false);
  return overridesFromPageConfig(row?.pageConfig);
}
