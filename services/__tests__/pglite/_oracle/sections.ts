// FROZEN ORACLE (2026-10-20): the pre-builder implementation, kept only so the parity test
// (nominationBundles.pglite.ts) proves the builders return the same bytes. Never import it from app code.
// Updated on merging develop (ce7ade4fe): BLD-2578 (#2563) stamps a signer's boost/pledge with its own time
// (`lastAt`, rows' `boosted_at` / `pledged_at`), the intended new behaviour; nothing else changed.
import { and, asc, count, desc, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import {
  nominationCatalystRallies as rallies,
  nominationCatalysts as nc,
  nominationSignatures as ns,
  nominationUpdates as nu,
  nominationVideos as nv,
  podcastEmbeddedMedia as em,
  profiles,
  topics,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { listTopicsWithStats } from "./topics";
import { jsonFlag, nominationPledgeEnabled, resolvePageIds, resolveSectionVisibility, sqlNamedColumns } from "@/services/nominations/pageShared";
import type { NominationPageQuery, NominationSubject, SignerMoneyFlags } from "@/services/nominations/types";
import type { FrozenPledgeReads, JsonRow, NominationPageSectionLimits, NominationPageSectionsBundle } from "./types";

const DEFAULT_LIMITS: Required<NominationPageSectionLimits> = {
  topics: 5,
  signatures: 6,
  featured_signatures: 6,
  videos: 12,
  media: 6,
  links: 6,
  catalysts: 8,
  updates: 5,
};

const NO_FLAGS: SignerMoneyFlags = { boosted: new Map(), pledged: new Map() };

/**
 * The first page of every list section with its true total (`get_nomination_page_sections`,
 * ported), in the RPC's JSON shape: topics, questions, media, links, supporters (all and
 * featured), catalysts, updates and videos. A section the page hides comes back empty. The
 * slices run in parallel; a signer's boosted / pledged flag comes from the frozen pledge read
 * over exactly the signers on the two supporter pages. Null when either slug is unknown.
 */
export async function getNominationPageSections(
  db: Db,
  query: NominationPageQuery & { limits?: NominationPageSectionLimits },
  frozen?: Pick<FrozenPledgeReads, "signerFlags">,
): Promise<NominationPageSectionsBundle | null> {
  const ids = await resolvePageIds(db, query);
  if (!ids) return null;
  const subject = { podcastId: ids.podcastId, nomineeProfileId: ids.nomineeId };
  const sections = resolveSectionVisibility(query.sectionDefaults, ids.pageConfig);
  const limits = { ...DEFAULT_LIMITS, ...definedOnly(query.limits) };

  const [shape, media, links, signatures, featured, catalysts, updates, videos] = await Promise.all([
    sections.shape === true ? shapeSlice(db, subject, limits.topics) : null,
    sections.context === true ? embeddedSlice(db, subject, "media", limits.media) : null,
    sections.deep_dive === true ? embeddedSlice(db, subject, "link", limits.links) : null,
    signatureSlice(db, subject, {}, limits.signatures),
    signatureSlice(db, subject, { featuredOnly: true }, limits.featured_signatures),
    sections.catalysts === true ? catalystSlice(db, subject, limits.catalysts) : null,
    sections.updates === true ? updateSlice(db, subject, limits.updates) : null,
    sections.featured_videos === true ? videoSlice(db, subject, limits.videos) : null,
  ]);

  const signerIds = Array.from(
    new Set([...signatures.rows, ...featured.rows].map((r) => r.signer_id).filter((id): id is string => typeof id === "string")),
  );
  // The flag RPCs' own gates (boost_enabled defaults on; pledging by `nomination_pledge_enabled`), so a pair without either skips the read.
  const config = (ids.podcastConfig ?? {}) as Record<string, unknown>;
  const read = {
    boosted: jsonFlag(config.boost_enabled) !== false,
    pledged: nominationPledgeEnabled(ids.pledgeOverride, ids.podcastConfig, ids.pledgeDefaultOn),
  };
  const flags = signerIds.length && frozen && (read.boosted || read.pledged) ? await frozen.signerFlags(subject, signerIds, read) : NO_FLAGS;

  return {
    topics: shape?.topics ?? [],
    questions: shape?.questions ?? [],
    total_topics: shape?.totalTopics ?? 0,
    total_questions: shape?.totalQuestions ?? 0,
    media: media?.rows ?? [],
    total_media: media?.total ?? 0,
    links: links?.rows ?? [],
    total_links: links?.total ?? 0,
    signatures: signatures.rows.map((r) => withFlags(r, flags)),
    total_signatures: signatures.total,
    featured_signatures: featured.rows.map((r) => withFlags(r, flags)),
    total_featured_signatures: featured.total,
    catalysts: catalysts?.rows ?? [],
    total_catalysts: catalysts?.total ?? 0,
    updates: updates?.rows ?? [],
    total_updates: updates?.total ?? 0,
    videos: videos?.rows ?? [],
    total_videos: videos?.total ?? 0,
    sections,
    limits,
  };
}

const definedOnly = (limits: NominationPageSectionLimits | undefined) =>
  Object.fromEntries(Object.entries(limits ?? {}).filter(([, v]) => typeof v === "number")) as NominationPageSectionLimits;

const total = (rows: { n: number }[]) => Number(rows[0]?.n ?? 0);

/** Statements and questions through `listTopicsWithStats` (page 1, most upvoted, 30-day window). */
async function shapeSlice(db: Db, subject: NominationSubject, limit: number) {
  const page = (type: "statement" | "question") =>
    listTopicsWithStats(db, {
      podcastId: subject.podcastId,
      speakerProfileId: subject.nomineeProfileId,
      type,
      sort: "most_upvoted",
      trendingDays: 30,
      limit,
      offset: 0,
    }).then((rows) => rows as unknown as JsonRow[]);
  const [statements, questions, totals] = await Promise.all([
    page("statement"),
    page("question"),
    db
      .select({
        statements: sql<number>`(count(*) filter (where ${topics.type} = 'statement'))::int`,
        questions: sql<number>`(count(*) filter (where ${topics.type} = 'question'))::int`,
      })
      .from(topics)
      .where(and(eq(topics.podcastId, subject.podcastId), eq(topics.speakerProfileId, subject.nomineeProfileId))),
  ]);
  return {
    topics: statements,
    questions,
    totalTopics: Number(totals[0]?.statements ?? 0),
    totalQuestions: Number(totals[0]?.questions ?? 0),
  };
}

/** Approved embeds shown on the nomination, of one asset type: whole rows, by `order` then newest. */
async function embeddedSlice(db: Db, subject: NominationSubject, assetType: "media" | "link", limit: number) {
  const where = and(
    eq(em.podcastId, subject.podcastId),
    eq(em.nomineeProfileId, subject.nomineeProfileId),
    eq(em.status, "approved"),
    eq(em.showOnNomination, true),
    eq(em.assetType, assetType),
  );
  const [rows, n] = await Promise.all([
    db.select(sqlNamedColumns(em)).from(em).where(where).orderBy(asc(em.order), desc(em.createdAt)).limit(limit),
    db.select({ n: count() }).from(em).where(where),
  ]);
  return { rows: rows as JsonRow[], total: total(n) };
}

/** The supporter lists' narrowing: data, never a mode. */
export interface SupporterFilter {
  featuredOnly?: boolean;
  withComment?: boolean;
}

/** One supporter list's first page: its narrowing and size. */
export interface SupporterPageRequest {
  filter?: SupporterFilter;
  limit: number;
}

/**
 * Supporter lists' first pages, each with its total, and every signer's money flags from ONE flags
 * read over all of them (the live holes ask for All and Featured together): the same rows,
 * projection and flags as the page's sections bundle. Boosted and pledged are always asked here.
 */
export async function listSupporterPages(
  db: Db,
  query: NominationSubject & { pages: SupporterPageRequest[] },
  frozen?: Pick<FrozenPledgeReads, "signerFlags">,
): Promise<{ rows: JsonRow[]; total: number }[]> {
  const subject = { podcastId: query.podcastId, nomineeProfileId: query.nomineeProfileId };
  const slices = await Promise.all(query.pages.map((page) => signatureSlice(db, subject, page.filter ?? {}, Math.max(1, Math.trunc(page.limit)))));
  const signerIds = Array.from(
    new Set(slices.flatMap((slice) => slice.rows.map((r) => r.signer_id)).filter((id): id is string => typeof id === "string")),
  );
  const flags = signerIds.length && frozen ? await frozen.signerFlags(subject, signerIds, { boosted: true, pledged: true }) : NO_FLAGS;
  return slices.map((slice) => ({ rows: slice.rows.map((r) => withFlags(r, flags)), total: slice.total }));
}

/** One supporter list's first page (the Supporters section's tabs, read per request), so a tab renders as the first paint did. */
export async function listSupporters(
  db: Db,
  query: NominationSubject & SupporterPageRequest,
  frozen?: Pick<FrozenPledgeReads, "signerFlags">,
): Promise<{ rows: JsonRow[]; total: number }> {
  const [page] = await listSupporterPages(
    db,
    { podcastId: query.podcastId, nomineeProfileId: query.nomineeProfileId, pages: [{ filter: query.filter, limit: query.limit }] },
    frozen,
  );
  return page;
}

/**
 * A page of signatures, newest first, redacted in the projection: a non-public row has no
 * names, "Anonymous" as its display name and no signer.
 */
async function signatureSlice(db: Db, subject: NominationSubject, filter: SupporterFilter, limit: number) {
  const filters: SQL[] = [eq(ns.podcastId, subject.podcastId), eq(ns.nomineeProfileId, subject.nomineeProfileId)];
  if (filter.featuredOnly) filters.push(eq(ns.isFeatured, true));
  if (filter.withComment) filters.push(isNotNull(ns.comment));
  const where = and(...filters);
  const [rows, n] = await Promise.all([
    db
      .select({
        id: ns.id,
        podcastId: ns.podcastId,
        xHandle: ns.xHandle,
        signerId: ns.signerId,
        firstName: ns.firstName,
        lastName: ns.lastName,
        displayName: ns.displayName,
        comment: ns.comment,
        isPublic: ns.isPublic,
        isFeatured: ns.isFeatured,
        signatureNumber: ns.signatureNumber,
        createdAt: ns.createdAt,
        inviteCode: ns.inviteCode,
        source: ns.source,
        contentUrl: ns.contentUrl,
        signerProfileId: profiles.id,
        signerSlug: profiles.slug,
        signerImage: profiles.imageUrl,
        signerHandle: profiles.xHandle,
      })
      .from(ns)
      .leftJoin(profiles, eq(profiles.id, ns.signerId))
      .where(where)
      .orderBy(desc(ns.createdAt))
      .limit(limit),
    db.select({ n: count() }).from(ns).where(where),
  ]);
  return {
    total: total(n),
    rows: rows.map((r) => {
      const open = r.isPublic === true;
      return {
        id: r.id,
        podcast_id: r.podcastId,
        x_handle: r.xHandle,
        signer_id: r.signerId,
        first_name: open ? r.firstName : null,
        last_name: open ? r.lastName : null,
        display_name: open ? r.displayName : "Anonymous",
        comment: r.comment,
        is_public: r.isPublic,
        is_featured: r.isFeatured,
        signature_number: r.signatureNumber,
        created_at: r.createdAt,
        invite_code: r.inviteCode,
        source: r.source,
        content_url: r.contentUrl,
        signer:
          open && r.signerProfileId
            ? { id: r.signerProfileId, slug: r.signerSlug, avatar_url: r.signerImage, x_handle: r.signerHandle }
            : null,
      } as JsonRow;
    }),
  };
}

function withFlags(row: JsonRow, flags: SignerMoneyFlags): JsonRow {
  const signer = typeof row.signer_id === "string" ? row.signer_id : null;
  const boost = signer ? flags.boosted.get(signer) : undefined;
  const pledge = signer ? flags.pledged.get(signer) : undefined;
  const { signer: signerRow, ...rest } = row;
  return {
    ...rest,
    boosted: boost !== undefined,
    boost_amount_cents: boost?.cents ?? null,
    boosted_at: boost?.lastAt ?? null,
    pledged: pledge !== undefined,
    pledge_amount_cents: pledge?.cents ?? null,
    pledged_at: pledge?.lastAt ?? null,
    signer: signerRow,
  };
}

/** Catalysts, supported first, then display order, then oldest, each with its rally count. */
async function catalystSlice(db: Db, subject: NominationSubject, limit: number) {
  const where = and(eq(nc.podcastId, subject.podcastId), eq(nc.nomineeProfileId, subject.nomineeProfileId));
  const supported = sql<boolean>`coalesce(${nc.supported}, false)`;
  const [rows, n] = await Promise.all([
    db
      .select({
        id: nc.id,
        podcast_id: nc.podcastId,
        x_handle: nc.xHandle,
        name: nc.name,
        image_url: nc.imageUrl,
        social_url: nc.socialUrl,
        social_links: sql<unknown[]>`coalesce(${nc.socialLinks}, '[]'::jsonb)`,
        descriptor: nc.descriptor,
        comment: nc.comment,
        supported,
        support_proof_url: nc.supportProofUrl,
        rally_count: sql<number>`(select count(*)::int from ${rallies} where ${rallies.catalystId} = ${nc.id})`,
        display_order: nc.displayOrder,
        created_at: nc.createdAt,
      })
      .from(nc)
      .where(where)
      .orderBy(desc(supported), asc(nc.displayOrder), asc(nc.createdAt))
      .limit(limit),
    db.select({ n: count() }).from(nc).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r, rally_count: Number(r.rally_count) })) as JsonRow[], total: total(n) };
}

/** The nomination's updates, newest first. */
async function updateSlice(db: Db, subject: NominationSubject, limit: number) {
  const where = and(eq(nu.podcastId, subject.podcastId), eq(nu.nomineeProfileId, subject.nomineeProfileId));
  const [rows, n] = await Promise.all([
    db
      .select({
        id: nu.id,
        podcast_id: nu.podcastId,
        x_handle: nu.xHandle,
        title: nu.title,
        content: nu.content,
        is_pinned: sql<boolean>`false`,
        created_at: nu.createdAt,
        updated_at: nu.updatedAt,
      })
      .from(nu)
      .where(where)
      .orderBy(desc(nu.createdAt))
      .limit(limit),
    db.select({ n: count() }).from(nu).where(where),
  ]);
  return { rows: rows as JsonRow[], total: total(n) };
}

/**
 * Approved, ready videos, featured first then newest, each with its voter under
 * `nomination_signatures` (redacted like the supporters).
 */
async function videoSlice(db: Db, subject: NominationSubject, limit: number) {
  const where = and(
    eq(nv.podcastId, subject.podcastId),
    eq(nv.nomineeProfileId, subject.nomineeProfileId),
    eq(nv.moderationStatus, "approved"),
    eq(nv.status, "ready"),
  );
  const [rows, n] = await Promise.all([
    db
      .select({
        id: nv.id,
        podcastId: nv.podcastId,
        xHandle: nv.xHandle,
        signatureId: nv.signatureId,
        mediaType: nv.mediaType,
        muxPlaybackId: nv.muxPlaybackId,
        status: nv.status,
        durationSeconds: nv.durationSeconds,
        thumbnailUrl: nv.thumbnailUrl,
        isFeatured: nv.isFeatured,
        createdAt: nv.createdAt,
        sigId: ns.id,
        sigPublic: ns.isPublic,
        sigDisplay: ns.displayName,
        sigFirst: ns.firstName,
        sigLast: ns.lastName,
        voterId: profiles.id,
        voterImage: profiles.imageUrl,
      })
      .from(nv)
      .leftJoin(ns, eq(ns.id, nv.signatureId))
      .leftJoin(profiles, eq(profiles.id, ns.signerId))
      .where(where)
      .orderBy(desc(nv.isFeatured), desc(nv.createdAt))
      .limit(limit),
    db.select({ n: count() }).from(nv).where(where),
  ]);
  return {
    total: total(n),
    rows: rows.map((r) => {
      const open = r.sigPublic === true;
      return {
        id: r.id,
        podcast_id: r.podcastId,
        x_handle: r.xHandle,
        signature_id: r.signatureId,
        media_type: r.mediaType,
        mux_playback_id: r.muxPlaybackId,
        status: r.status,
        duration_seconds: r.durationSeconds,
        thumbnail_url: r.thumbnailUrl,
        is_featured: r.isFeatured,
        created_at: r.createdAt,
        nomination_signatures: r.sigId
          ? {
              display_name: open ? r.sigDisplay : "Anonymous",
              is_public: r.sigPublic,
              first_name: open ? r.sigFirst : null,
              last_name: open ? r.sigLast : null,
              signer: open && r.voterId ? { id: r.voterId, image_url: r.voterImage } : null,
            }
          : null,
      } as JsonRow;
    }),
  };
}
