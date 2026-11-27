// FROZEN ORACLE (2026-10-21): the speaker view's reads as develop read them (c5fd003dc:
// `services/nominations/speaker.ts` `getSpeakerStats` / `listSpeakerTopFans`,
// `services/campaigns/index.ts` `listSpeakerCampaigns`, and the Voices section's first page,
// `app/_shared/sections/voices/load.ts` `loadVoicesPageCached` → `services/media/embedded.ts`
// `listVoicesPage`). Kept only so the parity test proves the refactor returns the same bytes. Never
// import it from app code. See profileOracles.pglite.ts.
import { and, asc, count, countDistinct, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import {
  campaignSignatures,
  campaignSpeakerVotes,
  campaignSpeakers,
  campaigns,
  nominationSignatures as ns,
  podcastEmbeddedMedia as em,
  profiles,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { countOf, isoText, jsonObject, jsonRows, notHidden, pageOf, renderableImage, rowColumns, rowOf, runBundle, toHandle } from "./profileShared";

// ─── services/nominations/speaker.ts ────────────────────────────────────────

const ofSpeaker = (nomineeProfileId: string) => and(eq(ns.nomineeProfileId, nomineeProfileId), notHidden(ns.podcastId, ns.nomineeProfileId));

/** A person's three stat cells: the shows they are nominated on, every signature, their distinct fans. */
export async function getSpeakerStats(db: Db, input: { nomineeProfileId: string }) {
  const [row] = await db
    .select({
      shows: countDistinct(ns.podcastId),
      signatures: count(),
      fans: sql<number>`count(distinct coalesce(${ns.signerId}::text, lower(${ns.email})))::int`,
    })
    .from(ns)
    .where(ofSpeaker(input.nomineeProfileId));
  return { activeNominations: Number(row?.shows ?? 0), totalSignatures: Number(row?.signatures ?? 0), fanCount: Number(row?.fans ?? 0) };
}

/** A person's Featured Fans: the profiles that signed the most of their nominations (public signatures only). */
export async function listSpeakerTopFans(db: Db, input: { nomineeProfileId: string; limit: number }) {
  const where = and(ofSpeaker(input.nomineeProfileId), eq(ns.isPublic, true), sql`${ns.signerId} is not null`);
  const signatures = count().as("signatures");
  const lastAt = sql<string>`max(${ns.createdAt})`.as("last_at");
  const tally = db
    .select({ signerId: ns.signerId, signatures, lastAt, displayName: sql<string | null>`(array_agg(${ns.displayName} order by ${ns.createdAt} desc))[1]`.as("display_name") })
    .from(ns)
    .where(where)
    .groupBy(ns.signerId)
    .as("tally");
  const limit = Math.min(Math.max(1, Math.trunc(input.limit)), 50);
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: profiles.id,
        slug: profiles.slug,
        firstName: profiles.firstName,
        lastName: profiles.lastName,
        imageUrl: profiles.imageUrl,
        displayName: tally.displayName,
        signatures: tally.signatures,
      })
      .from(tally)
      .innerJoin(profiles, eq(profiles.id, tally.signerId))
      .orderBy(desc(tally.signatures), desc(tally.lastAt), profiles.id)
      .limit(limit),
    db.select({ n: countDistinct(ns.signerId) }).from(ns).where(where),
  ]);
  return {
    fans: rows.map((r) => ({
      profileId: r.id,
      slug: r.slug,
      name: r.displayName?.trim() || [r.firstName, r.lastName].filter(Boolean).join(" ").trim() || "Supporter",
      firstName: r.firstName,
      lastName: r.lastName,
      imageUrl: renderableImage(r.imageUrl, "person"),
      signatureCount: Number(r.signatures),
    })),
    total: Number(total?.n ?? 0),
  };
}

// ─── services/campaigns/index.ts ────────────────────────────────────────────

export interface VoterKey {
  signatureId?: string;
  anonymousId?: string;
}

/** The speaker's active campaigns by votes, each with up to five voters and whether this voter voted. */
export async function listSpeakerCampaigns(db: Db, { username, voter }: { username: string; voter: VoterKey }) {
  const handle = toHandle(username);
  if (!handle) return [];
  const rows = await db
    .select({
      id: campaignSpeakers.id,
      campaignId: campaignSpeakers.campaignId,
      slug: campaigns.slug,
      title: campaigns.title,
      hook: campaigns.hook,
      image: campaigns.heroImageUrl,
    })
    .from(campaignSpeakers)
    .innerJoin(campaigns, eq(campaigns.id, campaignSpeakers.campaignId))
    .where(and(eq(campaignSpeakers.xHandle, handle), isNull(campaigns.deletedAt), eq(campaigns.status, "active")));
  if (rows.length === 0) return [];

  const votes = await db
    .select({
      id: campaignSpeakerVotes.id,
      speakerId: campaignSpeakerVotes.campaignSpeakerId,
      signatureId: campaignSpeakerVotes.signatureId,
      anonymousId: campaignSpeakerVotes.anonymousId,
      createdAt: campaignSpeakerVotes.createdAt,
      displayName: campaignSignatures.displayName,
      firstName: campaignSignatures.firstName,
    })
    .from(campaignSpeakerVotes)
    .leftJoin(campaignSignatures, eq(campaignSignatures.id, campaignSpeakerVotes.signatureId))
    .where(inArray(campaignSpeakerVotes.campaignSpeakerId, rows.map((r) => r.id)))
    .orderBy(desc(campaignSpeakerVotes.createdAt));

  const counts = new Map<string, number>();
  const voters = new Map<string, { id: string; name: string; voted_at: string }[]>();
  const mine = new Set<string>();
  for (const v of votes) {
    counts.set(v.speakerId, (counts.get(v.speakerId) ?? 0) + 1);
    if ((voter.signatureId && v.signatureId === voter.signatureId) || (voter.anonymousId && v.anonymousId === voter.anonymousId)) mine.add(v.speakerId);
    const list = voters.get(v.speakerId) ?? [];
    if (list.length < 5) list.push({ id: v.id, name: v.displayName || v.firstName || "Anonymous", voted_at: v.createdAt ?? "" });
    voters.set(v.speakerId, list);
  }

  return rows
    .map((r) => ({
      id: r.id,
      campaign_id: r.campaignId,
      campaign_slug: r.slug,
      campaign_title: r.title,
      campaign_hook: r.hook ?? undefined,
      campaign_image_url: r.image ?? undefined,
      vote_count: counts.get(r.id) ?? 0,
      has_voted: mine.has(r.id),
      voters: voters.get(r.id) ?? [],
    }))
    .sort((a, b) => b.vote_count - a.vote_count);
}

// ─── services/media/embedded.ts (listVoicesPage) ────────────────────────────
// The profile page reads the speaker surface by profile id, never by a nomination's slugs, so the
// `pair` keying (`nominationKeys`, a nomination-page concern) is not part of this copy.

type EmbeddedSurface = "podcast" | "speaker" | "nomination";
type EmbeddedAssetType = "media" | "link";

interface EmbeddedListKeys {
  surface: EmbeddedSurface;
  podcastId: string | null;
  nomineeProfileId: string | null;
  assetTypes: EmbeddedAssetType[];
  statuses?: string[];
  limit?: number;
}

const MAX_LIMIT = 200;

function scopeOf(q: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId">): SQL | null {
  if (q.surface === "podcast") return q.podcastId ? and(eq(em.podcastId, q.podcastId), eq(em.showOnPodcast, true))! : null;
  if (q.surface === "nomination") {
    return q.podcastId && q.nomineeProfileId ? and(eq(em.podcastId, q.podcastId), eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnNomination, true))! : null;
  }
  return q.nomineeProfileId ? and(eq(em.nomineeProfileId, q.nomineeProfileId), eq(em.showOnSpeaker, true))! : null;
}

const isLink = sql`(${em.assetType} = 'link')`;

function embeddedMediaQuery(db: Db, query: EmbeddedListKeys & { mediaFirst?: boolean }) {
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

type EmbeddedListRow = Record<string, unknown> & { assetType: string };

export interface OracleVoicesPage {
  media: { rows: EmbeddedListRow[]; total: number };
  links: { rows: EmbeddedListRow[]; total: number };
}

type VoicesRaw = { row: unknown; total?: unknown; media_total: unknown };

const NO_VOICES: OracleVoicesPage = { media: { rows: [], total: 0 }, links: { rows: [], total: 0 } };

const voicesScope = (q: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId"> & { shown: number }, assetTypes: EmbeddedAssetType[], mediaFirst = false) => ({
  surface: q.surface,
  podcastId: q.podcastId,
  nomineeProfileId: q.nomineeProfileId,
  limit: q.shown,
  assetTypes,
  mediaFirst,
});

function voicesPageColumns(db: Db, query: Pick<EmbeddedListKeys, "surface" | "podcastId" | "nomineeProfileId"> & { shown: number; linkList?: boolean }) {
  const merged = embeddedMediaQuery(db, voicesScope(query, ["media", "link"], true));
  if (!merged) return null;
  return {
    merged: jsonRows<VoicesRaw>(merged, sql`s.n`),
    ...(query.linkList ? { links: jsonRows<VoicesRaw>(embeddedMediaQuery(db, voicesScope(query, ["link"]))!, sql`s.n`) } : {}),
  };
}

function toVoicesPage(raws: VoicesRaw[], linkRaws: VoicesRaw[] | null): OracleVoicesPage {
  const rows = raws.map(rowOf<EmbeddedListRow>);
  const total = Number(raws[0]?.total ?? 0);
  const mediaTotal = Number(raws[0]?.media_total ?? 0);
  return {
    media: { rows: rows.filter((r) => r.assetType !== "link"), total: mediaTotal },
    links: linkRaws ? pageOf(linkRaws, rowOf<EmbeddedListRow>) : { rows: rows.filter((r) => r.assetType === "link"), total: total - mediaTotal },
  };
}

/** The Voices section's first `shown` rows, one statement: media first, links after, each kind's total. */
export async function listVoicesPage(
  db: Db,
  input: { surface: EmbeddedSurface; podcastId: string | null; nomineeProfileId: string | null; shown: number; linkList?: boolean },
): Promise<OracleVoicesPage> {
  const query = { ...input };
  if (!query.linkList) {
    const merged = embeddedMediaQuery(db, voicesScope(query, ["media", "link"], true));
    return merged ? toVoicesPage((await merged) as VoicesRaw[], null) : NO_VOICES;
  }
  const columns = voicesPageColumns(db, query);
  if (!columns) return NO_VOICES;
  const bundle = (await runBundle(db, columns)) as { merged: VoicesRaw[]; links?: VoicesRaw[] };
  return toVoicesPage(bundle.merged, bundle.links ?? null);
}
