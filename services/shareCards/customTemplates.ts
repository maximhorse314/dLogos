import { and, asc, eq, isNull, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { customShareTemplates, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import type { HubKind } from "@/schemas/adminHub";
import { buildHeroOrderMap } from "@/lib/share-templates/heroCarousel";

/**
 * The ONE place `custom_share_templates` rows are read and written: a page's nine admin-uploaded
 * card images (`slot` 1..9) and which of them its hero carousel rotates (`carousel_position`).
 *
 * THE UNIQUE INDEX IS ON COALESCED COLUMNS (`entity_type, COALESCE(podcast_id, zero-uuid),
 * COALESCE(profile_id, zero-uuid), slot`), because a podcast row has a NULL `profile_id` and a plain
 * UNIQUE treats NULLs as distinct. An `ON CONFLICT (columns)` cannot name that index, so a write is
 * select-then-update-or-insert, and a NULL half is matched with `is null` (`= null` matches nothing).
 */

export interface CustomTemplateRef {
  kind: HubKind;
  podcastId: string | null;
  profileId: string | null;
}

export interface CustomTemplateRow {
  id: string;
  entity_type: HubKind;
  podcast_id: string | null;
  profile_id: string | null;
  slot: number;
  image_url: string;
  width: number | null;
  height: number | null;
  bytes: number | null;
  carousel_position: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomTemplateValues {
  image_url: string;
  bytes: number;
  width?: number | null;
  height?: number | null;
  created_by?: string | null;
}

const t = customShareTemplates;

function scope(ref: CustomTemplateRef): SQL {
  return and(
    eq(t.entityType, ref.kind),
    ref.podcastId ? eq(t.podcastId, ref.podcastId) : isNull(t.podcastId),
    ref.profileId ? eq(t.profileId, ref.profileId) : isNull(t.profileId),
  )!;
}

const COLUMNS = {
  id: t.id,
  entityType: t.entityType,
  podcastId: t.podcastId,
  profileId: t.profileId,
  slot: t.slot,
  imageUrl: t.imageUrl,
  width: t.width,
  height: t.height,
  bytes: t.bytes,
  carouselPosition: t.carouselPosition,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
};
type Selected = Omit<typeof t.$inferSelect, "createdBy">;

const toRow = (r: Selected): CustomTemplateRow => ({
  id: r.id,
  entity_type: r.entityType as HubKind,
  podcast_id: r.podcastId,
  profile_id: r.profileId,
  slot: r.slot,
  image_url: r.imageUrl,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
  carousel_position: r.carouselPosition,
  created_at: r.createdAt,
  updated_at: r.updatedAt,
});

/** One slot's row, or null. */
export async function findCustomTemplateRow(db: Db, { ref, slot }: { ref: CustomTemplateRef; slot: number }): Promise<CustomTemplateRow | null> {
  const [row] = await db.select(COLUMNS).from(t).where(and(scope(ref), eq(t.slot, slot))).limit(1);
  return row ? toRow(row) : null;
}

/** Every slot with an image, by slot. */
export async function listCustomTemplateRows(db: Db, { ref }: { ref: CustomTemplateRef }): Promise<CustomTemplateRow[]> {
  const rows = await db.select(COLUMNS).from(t).where(scope(ref)).orderBy(asc(t.slot));
  return rows.map(toRow);
}

/**
 * Puts an image in a slot (select-then-update-or-insert, in one transaction). `carousel_position`
 * is never touched (re-uploading must not pull a slot into or out of the carousel), and `created_by`
 * is insert-only (who first put an image in the slot).
 */
export async function upsertCustomTemplateRow(
  db: Db,
  { ref, slot, values }: { ref: CustomTemplateRef; slot: number; values: CustomTemplateValues },
): Promise<CustomTemplateRow> {
  const update = { imageUrl: values.image_url, bytes: values.bytes, ...(values.width !== undefined ? { width: values.width } : null), ...(values.height !== undefined ? { height: values.height } : null) };
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: t.id }).from(t).where(and(scope(ref), eq(t.slot, slot))).for("update").limit(1);
    const [row] = existing
      ? await tx.update(t).set({ ...update, updatedAt: new Date().toISOString() }).where(eq(t.id, existing.id)).returning(COLUMNS)
      : await tx
          .insert(t)
          .values({ entityType: ref.kind, podcastId: ref.podcastId, profileId: ref.profileId, slot, createdBy: values.created_by ?? null, ...update })
          .returning(COLUMNS);
    return toRow(row);
  });
}

/** Empties a slot. */
export async function deleteCustomTemplateRow(db: Db, { ref, slot }: { ref: CustomTemplateRef; slot: number }): Promise<void> {
  await db.delete(t).where(and(scope(ref), eq(t.slot, slot)));
}

/**
 * Sets the carousel to exactly `order` (the first slot becomes position 1, the page's default
 * og:image); an empty order empties it. One transaction: every slot is checked first (a slot with
 * no image is `invalid_input` with `details.slot`, never skipped, which would save a different
 * order), then every position is cleared (the partial unique index per page would refuse a swap
 * otherwise) and set. All of it lands or none of it.
 */
export async function setCarouselPositions(db: Db, { ref, order }: { ref: CustomTemplateRef; order: number[] }): Promise<{ slots: number[] }> {
  await db.transaction(async (tx) => {
    if (order.length) {
      const present = new Set((await tx.select({ slot: t.slot }).from(t).where(scope(ref)).for("update")).map((r) => r.slot));
      const missing = order.find((slot) => !present.has(slot));
      if (missing !== undefined) throw new AppError("invalid_input", { details: { reason: "carousel_slot_missing", slot: missing } });
    }
    await tx.update(t).set({ carouselPosition: null }).where(scope(ref));
    const positions = buildHeroOrderMap(order);
    for (const slot of order) {
      const position = positions[slot];
      if (position != null) await tx.update(t).set({ carouselPosition: position }).where(and(scope(ref), eq(t.slot, slot)));
    }
  });
  return { slots: order };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One custom card as the share surfaces read it (`hero_order` = `carousel_position`). */
export interface NominationShareTemplate {
  slot: number;
  image_url: string;
  width: number | null;
  height: number | null;
  hero_order: number | null;
}

/**
 * A nomination's custom share cards (the rally deck, the share preview), by slot. The nominee is
 * named by profile id or slug; a nominee nobody is on file under has no cards (an empty list).
 */
export async function listNominationShareTemplates(db: Db, { podcastId, nominee }: { podcastId: string; nominee: string }): Promise<NominationShareTemplate[]> {
  const key = nominee.trim().toLowerCase();
  const rows = await db
    .select({ slot: t.slot, imageUrl: t.imageUrl, width: t.width, height: t.height, carouselPosition: t.carouselPosition })
    .from(t)
    .innerJoin(profiles, eq(profiles.id, t.profileId))
    .where(and(eq(t.entityType, "nomination"), eq(t.podcastId, podcastId), UUID_RE.test(key) ? eq(profiles.id, key) : eq(profiles.slug, key)))
    .orderBy(asc(t.slot));
  return rows.map((r) => ({ slot: r.slot, image_url: r.imageUrl, width: r.width ?? null, height: r.height ?? null, hero_order: r.carouselPosition ?? null }));
}
