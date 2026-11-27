// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, asc, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { podcastEmbeddedMedia as em, profiles } from "@/db/schema";
import type { EmbeddedAssetType, EmbeddedMediaRow, EmbeddedStatus } from "@/services/media/types";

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
  assetTypes: EmbeddedAssetType[];
  /** Default: approved only (what pages show). The Admin Hub's Manage reads every status. */
  statuses?: EmbeddedStatus[];
  limit?: number;
}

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
const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

/** The rows a subject's list holds, or null when the subject cannot scope a list. */
function scopeOf(q: Pick<EmbeddedListQuery, "surface" | "podcastId" | "nomineeProfileId">): SQL | null {
  if (q.surface === "podcast") return q.podcastId ? and(eq(em.podcastId, q.podcastId), eq(em.showOnPodcast, true))! : null;
  if (q.surface === "nomination") {
    return q.podcastId && q.nomineeProfileId ? and(eq(em.podcastId, q.podcastId), eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnNomination, true))! : null;
  }
  return q.nomineeProfileId ? and(eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnSpeaker, true))! : null;
}

/**
 * A subject's embedded media, in display order (`order`, then newest), the first `limit` rows and the
 * list's total. A subject that cannot scope a list (no podcast for a show, no profile for a person)
 * is empty.
 */
export async function listEmbeddedMedia(db: Db, query: EmbeddedListQuery): Promise<{ rows: EmbeddedListRow[]; total: number }> {
  const scope = scopeOf(query);
  if (!scope || query.assetTypes.length === 0) return { rows: [], total: 0 };
  const where = and(scope, inArray(em.status, query.statuses ?? ["approved"]), inArray(em.assetType, query.assetTypes));
  const limit = Math.min(Math.max(1, Math.trunc(query.limit ?? 50)), MAX_LIMIT);
  const [rows, [total]] = await Promise.all([
    db
      .select({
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
        approvedAt: em.approvedAt,
        createdAt: em.createdAt,
        updatedAt: em.updatedAt,
        submitterId: profiles.id,
        submitterFirstName: profiles.firstName,
        submitterLastName: profiles.lastName,
        submitterXHandle: profiles.xHandle,
        submitterImageUrl: profiles.imageUrl,
        submitterSlug: profiles.slug,
      })
      .from(em)
      .leftJoin(profiles, eq(profiles.id, em.creatorId))
      .where(where)
      .orderBy(asc(em.order), desc(em.createdAt), asc(em.id))
      .limit(limit),
    db.select({ n: count() }).from(em).where(where),
  ]);
  return {
    total: total?.n ?? 0,
    rows: rows.map((r) => ({
      id: r.id,
      podcastId: r.podcastId,
      nomineeProfileId: r.nomineeProfileId,
      assetUrl: r.assetUrl,
      description: r.description,
      assetType: r.assetType as EmbeddedAssetType,
      status: r.status as EmbeddedStatus,
      showOnPodcast: r.showOnPodcast,
      showOnSpeaker: r.showOnSpeaker,
      showOnNomination: r.showOnNomination,
      order: r.order,
      creatorId: r.creatorId,
      approverId: r.approverId,
      approvedAt: iso(r.approvedAt),
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      submitter: r.submitterId
        ? { id: r.submitterId, firstName: r.submitterFirstName, lastName: r.submitterLastName, xHandle: r.submitterXHandle, imageUrl: r.submitterImageUrl, slug: r.submitterSlug }
        : null,
    })),
  };
}
