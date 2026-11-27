import { and, asc, count, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { countOf, type IdRef, isoText, jsonObject, jsonRows, pageOf, rowColumns, rowOf, runBundle } from "@/db/bundle";
import { podcastEmbeddedMedia as em, podcasts, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles";
import { nominationKeys } from "@/services/nominations/pairKeys";
import type { NominationPair } from "@/services/nominations/types";
import type { EmbeddedAssetType, EmbeddedMediaRow, EmbeddedPlacement, EmbeddedStatus } from "./types";

/**
 * EMBEDDED MEDIA: clips, posts and links shown on a podcast, speaker or nomination page
 * ("Community Highlights", "What People Are Saying", Deep Dive links). Keyed by the podcast and the
 * nominee's profile id; each `show_on_*` flag puts a row on one page's list.
 */

/** Whose list: a show's, a speaker's, or a nomination's (both). */
export type EmbeddedSurface = "podcast" | "speaker" | "nomination";

export interface EmbeddedListQuery {
  surface: EmbeddedSurface;
  podcastId: string | null;
  nomineeProfileId: string | null;
  /** A nomination named by its slugs instead of ids (the nomination page's first wave): resolved in the statement. */
  pair?: NominationPair;
  assetTypes: EmbeddedAssetType[];
  /** Default: approved only (what pages show). The Admin Hub's Manage reads every status. */
  statuses?: EmbeddedStatus[];
  limit?: number;
}

/** The query's ids, or its pair's slugs as expressions the statement resolves. */
function keyed<Q extends Pick<EmbeddedListQuery, "podcastId" | "nomineeProfileId" | "pair">>(q: Q): Omit<Q, "podcastId" | "nomineeProfileId" | "pair"> & { podcastId: IdRef | null; nomineeProfileId: IdRef | null } {
  const { pair, ...rest } = q;
  return (pair ? { ...rest, ...nominationKeys(pair) } : rest) as Omit<Q, "podcastId" | "nomineeProfileId" | "pair"> & { podcastId: IdRef | null; nomineeProfileId: IdRef | null };
}

/** A list query as a builder takes it: ids may be expressions the statement resolves (`IdRef`). */
export type EmbeddedListKeys = Omit<EmbeddedListQuery, "podcastId" | "nomineeProfileId"> & { podcastId: IdRef | null; nomineeProfileId: IdRef | null };

export interface EmbeddedSubmitter {
  id: string;
  firstName: string | null;
  lastName: string | null;
  xHandle: string | null;
  imageUrl: string | null;
  slug: string | null;
}

export interface EmbeddedListRow extends EmbeddedMediaRow {
  podcastId: string | null;
  nomineeProfileId: string | null;
  creatorId: string | null;
  approverId: string | null;
  approvedAt: string | null;
  updatedAt: string | null;
  /** Who submitted it, when the creator is a profile (seeded rows have none). */
  submitter: EmbeddedSubmitter | null;
}

const MAX_LIMIT = 200;

/** The rows a subject's list holds, or null when the subject cannot scope a list. */
function scopeOf(q: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId">): SQL | null {
  if (q.surface === "podcast") return q.podcastId ? and(eq(em.podcastId, q.podcastId), eq(em.showOnPodcast, true))! : null;
  if (q.surface === "nomination") {
    return q.podcastId && q.nomineeProfileId ? and(eq(em.podcastId, q.podcastId), eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnNomination, true))! : null;
  }
  return q.nomineeProfileId ? and(eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnSpeaker, true))! : null;
}

/** Display order: `order`, then newest, then id. With `mediaFirst`, every `media` row before any `link`. */
const isLink = sql`(${em.assetType} = 'link')`;

/**
 * THE EMBEDDED LIST (builder, `db/bundle.ts`): a subject's approved items of these kinds in display order,
 * the first `limit` (at most 200), each with its submitter. `mediaFirst` is the Voices section's "All":
 * one list, media first, links after, and `media_total` (how many of the list are media). A subject
 * that cannot scope a list is null.
 */
export function embeddedMediaQuery(db: Db, query: EmbeddedListKeys & { mediaFirst?: boolean }) {
  const scope = scopeOf(query);
  if (!scope || query.assetTypes.length === 0) return null;
  const where = and(scope, inArray(em.status, query.statuses ?? ["approved"]), inArray(em.assetType, query.assetTypes));
  const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? 50)), MAX_LIMIT);
  const page = db
    .select({ id: em.id, link: sql<boolean>`${isLink}`.as("page_link"), position: em.order, at: em.createdAt })
    .from(em)
    .where(where)
    .orderBy(...(query.mediaFirst ? [asc(isLink)] : []), asc(em.order), desc(em.createdAt), asc(em.id))
    .limit(limit)
    .as("page");
  const order = [...(query.mediaFirst ? [asc(page.link)] : []), asc(page.position), desc(page.at), asc(page.id)];
  const row = jsonObject({
    id: em.id,
    podcastId: em.podcastId,
    nomineeProfileId: em.nomineeProfileId,
    assetUrl: em.assetUrl,
    description: em.description,
    assetType: em.assetType,
    status: em.status,
    showOnPodcast: em.showOnPodcast,
    showOnSpeaker: em.showOnSpeaker,
    showOnNomination: em.showOnNomination,
    order: em.order,
    creatorId: em.creatorId,
    approverId: em.approverId,
    approvedAt: isoText(em.approvedAt),
    createdAt: isoText(em.createdAt),
    updatedAt: isoText(em.updatedAt),
    submitter: sql`case when ${profiles.id} is not null then ${jsonObject({
      id: profiles.id,
      firstName: profiles.firstName,
      lastName: profiles.lastName,
      xHandle: profiles.xHandle,
      imageUrl: profiles.imageUrl,
      slug: profiles.slug,
    })} end`,
  });
  return db
    .select({ ...rowColumns(row, order, countOf(em, where)), media_total: countOf(em, and(where, sql`not ${isLink}`)).as("media_total") })
    .from(page)
    .innerJoin(em, eq(em.id, page.id))
    .leftJoin(profiles, eq(profiles.id, em.creatorId))
    .orderBy(...order);
}

/** A subject's embedded media (`embeddedMediaQuery`), the first `limit` rows and the list's total: one statement. */
export async function listEmbeddedMedia(db: Db, query: EmbeddedListQuery): Promise<{ rows: EmbeddedListRow[]; total: number }> {
  const builder = embeddedMediaQuery(db, keyed(query));
  if (!builder) return { rows: [], total: 0 };
  const { rows, total } = pageOf(await builder, rowOf<EmbeddedListRow>);
  return { total, rows };
}

export interface VoicesPage {
  media: { rows: EmbeddedListRow[]; total: number };
  links: { rows: EmbeddedListRow[]; total: number };
}

export type VoicesRaw = { row: unknown; total?: unknown; media_total: unknown };

/**
 * The Voices section's first `shown` rows, ONE statement: one list, media first, links after
 * (`embeddedMediaQuery` with `mediaFirst`), split back into its media and the links that fill the
 * slots media leaves, with each kind's total. `linkList` adds the links on their own (the "Others"
 * tab) as a second list in the same statement.
 */
export async function listVoicesPage(
  db: Db,
  input: Pick<EmbeddedListQuery, "surface" | "podcastId" | "nomineeProfileId" | "pair"> & { shown: number; linkList?: boolean },
): Promise<VoicesPage> {
  const query = { ...input, ...keyed(input) };
  if (!query.linkList) {
    const merged = embeddedMediaQuery(db, voicesScope(query, ["media", "link"], true));
    return merged ? toVoicesPage(await merged, null) : NO_VOICES;
  }
  const columns = voicesPageColumns(db, query);
  if (!columns) return NO_VOICES;
  const bundle = await runBundle(db, columns);
  return toVoicesPage(bundle.merged, bundle.links ?? null);
}

const NO_VOICES: VoicesPage = { media: { rows: [], total: 0 }, links: { rows: [], total: 0 } };

const voicesScope = (q: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId"> & { shown: number }, assetTypes: EmbeddedAssetType[], mediaFirst = false) => ({
  surface: q.surface,
  podcastId: q.podcastId,
  nomineeProfileId: q.nomineeProfileId,
  limit: q.shown,
  assetTypes,
  mediaFirst,
});

/**
 * `listVoicesPage`'s lists as JSON columns of a bundle (`merged`, and `links` for "Others"), for a
 * caller that adds them to its own statement (the nomination page's swap, beside the pair's gate);
 * map the row with `toVoicesPage`. Null for a subject that cannot scope a list.
 */
export function voicesPageColumns(db: Db, query: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId"> & { shown: number; linkList?: boolean }) {
  const merged = embeddedMediaQuery(db, voicesScope(query, ["media", "link"], true));
  if (!merged) return null;
  return {
    merged: jsonRows<VoicesRaw>(merged, sql`s.n`),
    ...(query.linkList ? { links: jsonRows<VoicesRaw>(embeddedMediaQuery(db, voicesScope(query, ["link"]))!, sql`s.n`) } : {}),
  };
}

/** The merged list (media first) and, for "Others", the links alone, as the section's two kinds. */
export function toVoicesPage(raws: VoicesRaw[], linkRaws: VoicesRaw[] | null): VoicesPage {
  const rows = raws.map(rowOf<EmbeddedListRow>);
  const total = Number(raws[0]?.total ?? 0);
  const mediaTotal = Number(raws[0]?.media_total ?? 0);
  return {
    media: { rows: rows.filter((r) => r.assetType !== "link"), total: mediaTotal },
    links: linkRaws ? pageOf(linkRaws, rowOf<EmbeddedListRow>) : { rows: rows.filter((r) => r.assetType === "link"), total: total - mediaTotal },
  };
}

const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** The next position at the bottom of every list the item will show on (the longest of them). */
async function nextOrder(db: Db, placement: EmbeddedPlacement, assetType: EmbeddedAssetType): Promise<number> {
  const lists = (
    [
      placement.showOnPodcast ? scopeOf({ surface: "podcast", ...placement }) : null,
      placement.showOnSpeaker ? scopeOf({ surface: "speaker", ...placement }) : null,
      placement.showOnNomination ? scopeOf({ surface: "nomination", ...placement }) : null,
    ] as (SQL | null)[]
  ).filter((s): s is SQL => s !== null);
  if (lists.length === 0) return 0;
  const counts = await Promise.all(lists.map((scope) => db.select({ n: count() }).from(em).where(and(scope, eq(em.assetType, assetType))).then(([r]) => r?.n ?? 0)));
  return Math.max(...counts);
}

/**
 * THE INSERT (core): one embedded item with its placement, status and attribution, at the bottom of
 * its lists unless `order` is given. The same item twice on one subject is `media_duplicate`. The
 * placement must name what each flag needs (a podcast for a show or nomination, a profile for a
 * speaker or nomination), else `invalid_input`.
 */
export async function insertEmbeddedMedia(
  db: Db,
  input: {
    placement: EmbeddedPlacement;
    url: string;
    description: string | null;
    assetType: EmbeddedAssetType;
    status: EmbeddedStatus;
    creatorId: string | null;
    approverId: string | null;
    order?: number;
  },
): Promise<{ id: string }> {
  const p = input.placement;
  const placed = (!p.showOnPodcast || p.podcastId) && (!p.showOnSpeaker || p.nomineeProfileId) && (!p.showOnNomination || (p.podcastId && p.nomineeProfileId)) && (p.podcastId || p.nomineeProfileId);
  if (!placed) throw new AppError("invalid_input", { details: { reason: "placement" } });
  if (p.podcastId) {
    const [podcast] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.id, p.podcastId)).limit(1);
    if (!podcast) throw new AppError("not_found", { details: { reason: "podcast" } });
  }
  const order = input.order ?? (await nextOrder(db, p, input.assetType));
  const now = new Date().toISOString();
  try {
    const [row] = await db
      .insert(em)
      .values({
        podcastId: p.podcastId,
        nomineeProfileId: p.nomineeProfileId,
        assetUrl: input.url,
        description: input.description,
        assetType: input.assetType,
        status: input.status,
        approvedAt: input.status === "approved" ? now : null,
        creatorId: input.creatorId,
        approverId: input.approverId,
        showOnPodcast: p.showOnPodcast,
        showOnSpeaker: p.showOnSpeaker,
        showOnNomination: p.showOnNomination,
        order,
      })
      .returning({ id: em.id });
    return { id: row.id };
  } catch (error) {
    if (pgCode(error) === "23505") throw new AppError("media_duplicate", { cause: error });
    throw error;
  }
}

/**
 * A fan's highlight ("Submit a Highlight"): approved on arrival, credited to them. The speaker is an
 * EXISTING profile (slug, or a handle the fan typed): an unknown one is `not_found`, never a new
 * person. A nomination placement needs the speaker.
 */
export async function submitEmbeddedMedia(
  db: Db,
  input: {
    podcastId: string;
    speaker: string | null;
    url: string;
    description: string | null;
    assetType: EmbeddedAssetType;
    showOnPodcast: boolean;
    showOnSpeaker: boolean;
    showOnNomination: boolean;
    creatorId: string | null;
  },
): Promise<{ id: string }> {
  if (input.showOnNomination && !input.speaker) throw new AppError("invalid_input", { details: { reason: "speaker_required" } });
  const speaker = input.speaker ? await resolvePerson(db, input.speaker) : null;
  if (input.speaker && !speaker) throw new AppError("not_found", { details: { reason: "speaker" } });
  return insertEmbeddedMedia(db, {
    placement: {
      podcastId: input.podcastId,
      nomineeProfileId: speaker?.id ?? null,
      showOnPodcast: input.showOnPodcast,
      showOnSpeaker: input.showOnSpeaker,
      showOnNomination: input.showOnNomination,
    },
    url: input.url,
    description: input.description,
    assetType: input.assetType,
    status: "approved",
    creatorId: input.creatorId,
    approverId: null,
  });
}

/** An admin's item (the Admin Hub, when ported): approved, credited to the author the admin picked. */
export async function addEmbeddedMediaAsAdmin(
  db: Db,
  input: { placement: EmbeddedPlacement; url: string; description: string | null; assetType: EmbeddedAssetType; order?: number; authorId: string | null },
): Promise<{ id: string }> {
  return insertEmbeddedMedia(db, { ...input, status: "approved", creatorId: input.authorId, approverId: input.authorId });
}
