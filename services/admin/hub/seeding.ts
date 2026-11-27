import { and, eq, isNull, max, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import {
  customShareTemplates,
  episodes,
  nominationCatalysts,
  nominationSponsors,
  nominationUpdates,
  podcastEmbeddedMedia,
  podcastHosts,
  podcastNominationMetadata,
  podcasts,
  profiles,
  topicComments,
  topics,
} from "@/db/schema";
import { SEEDING_SECTIONS } from "@/lib/admin/seedingTracker/sections";
import type { HubEntityRef } from "@/schemas/adminHub";
import { managedPodcastId, requireHubRole, type HubActor } from "../actor";
import type { HubSeedingStatus } from "./types";

/**
 * One page's seeding checklist (the port of RPC `get_admin_seeding_status`, same section ids and
 * flags). The section list comes from `SEEDING_SECTIONS`: the reads answer "is this seeded", the
 * registry "what sections does this page kind have", so a section with no flag is `seeded: false`
 * rather than missing (a checklist short by one looks complete). `lastSeededAt` is the newest
 * per-section timestamp, so an untouched page reports null. People are matched by profile id
 * (`nominee_profile_id`), never by handle (the people-identity rule; the RPC also matched handles).
 */

type Flag = { seeded: boolean; ts: string | null };
const flag = (seeded: boolean, ts: string | null | undefined): Flag => ({ seeded, ts: seeded ? ts ?? null : null });
const stamp = (ts: string | null | undefined): Flag => ({ seeded: !!ts, ts: ts ?? null });

const filled = (text: string | null | undefined) => !!text && text.trim().length > 0;
const nonEmpty = (list: unknown) => Array.isArray(list) && list.length > 0;
/** Postgres' `array_length(x, 1) > 0` over a text[] column (an array of one empty string counts). */
const arrayHas = (list: unknown) => Array.isArray(list) && list.length > 0;

async function newest(db: Db, table: PgTable, column: PgColumn, where: SQL | undefined): Promise<string | null> {
  const [row] = await db.select({ ts: max(column) }).from(table).where(where);
  return (row?.ts as string | null | undefined) ?? null;
}

async function podcastFlags(db: Db, podcastId: string): Promise<Record<string, Flag>> {
  const [[p], [host], [featured], clips, links, tps, etax] = await Promise.all([
    db
      .select({ description: podcasts.description, categories: podcasts.categories, socialLinks: podcasts.socialLinks, pageConfig: podcasts.pageConfig, newest: podcasts.newestEpisodePubAt, updatedAt: podcasts.updatedAt })
      .from(podcasts)
      .where(eq(podcasts.id, podcastId))
      .limit(1),
    db.select({ id: podcastHosts.id }).from(podcastHosts).where(eq(podcastHosts.podcastId, podcastId)).limit(1),
    db.select({ id: episodes.id }).from(episodes).where(and(eq(episodes.podcastId, podcastId), eq(episodes.isFeaturedOnPod, true))).limit(1),
    newest(db, podcastEmbeddedMedia, podcastEmbeddedMedia.createdAt, and(eq(podcastEmbeddedMedia.podcastId, podcastId), eq(podcastEmbeddedMedia.showOnPodcast, true), eq(podcastEmbeddedMedia.assetType, "media"))),
    newest(db, podcastEmbeddedMedia, podcastEmbeddedMedia.createdAt, and(eq(podcastEmbeddedMedia.podcastId, podcastId), eq(podcastEmbeddedMedia.showOnPodcast, true), eq(podcastEmbeddedMedia.assetType, "link"))),
    newest(db, topics, topics.createdAt, and(eq(topics.podcastId, podcastId), eq(topics.source, "ai"), isNull(topics.speakerProfileId))),
    newest(db, episodes, episodes.updatedAt, and(eq(episodes.podcastId, podcastId), sql<boolean>`coalesce(array_length(${episodes.categories}, 1), 0) > 0`)),
  ]);
  if (!p) return {};
  const config = (p.pageConfig ?? {}) as { similar_pods?: unknown; featured_episode_guids?: unknown };
  const at = p.updatedAt;
  return {
    description: flag(filled(p.description), at),
    categories: flag(arrayHas(p.categories), at),
    hosts: flag(!!host, at),
    social_links: flag(nonEmpty(p.socialLinks), at),
    similar_pods: flag(nonEmpty(config.similar_pods), at),
    topics_questions: stamp(tps),
    episode_taxonomy: stamp(etax),
    featured_episode: flag(nonEmpty(config.featured_episode_guids) || !!featured, at),
    latest_episode: flag(!!p.newest, at),
    clips: stamp(clips),
    deep_dives: stamp(links),
  };
}

async function speakerFlags(db: Db, profileId: string): Promise<Record<string, Flag>> {
  const [pr] = await db
    .select({ bio: profiles.bio, categories: profiles.categories, socialLinks: profiles.socialLinks, updatedAt: profiles.updatedAt })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!pr) return {};
  const media = await newest(db, podcastEmbeddedMedia, podcastEmbeddedMedia.createdAt, and(eq(podcastEmbeddedMedia.showOnSpeaker, true), eq(podcastEmbeddedMedia.nomineeProfileId, profileId)));
  return {
    bio: flag(filled(pr.bio), pr.updatedAt),
    categories: flag(arrayHas(pr.categories), pr.updatedAt),
    socials: flag(nonEmpty(pr.socialLinks), pr.updatedAt),
    embedded_media: stamp(media),
  };
}

const WPAS = "what people are saying";

async function nominationFlags(db: Db, podcastId: string, profileId: string): Promise<Record<string, Flag>> {
  const pairTopics = and(eq(topics.podcastId, podcastId), eq(topics.speakerProfileId, profileId));
  const isWpas = sql<boolean>`lower(trim(coalesce(${topics.title}, ''))) = ${WPAS}`;
  const commentOn = async (where: SQL | undefined) => {
    const [row] = await db.select({ ts: max(topicComments.createdAt) }).from(topicComments).innerJoin(topics, eq(topics.id, topicComments.topicId)).where(where);
    return (row?.ts as string | null | undefined) ?? null;
  };
  const [[md], tp, cm, wpasComments, wpasMedia, up, ca, cs, sp] = await Promise.all([
    db
      .select({ why: podcastNominationMetadata.whyThisMatters, tags: podcastNominationMetadata.tags, updatedAt: podcastNominationMetadata.updatedAt })
      .from(podcastNominationMetadata)
      .where(and(eq(podcastNominationMetadata.podcastId, podcastId), eq(podcastNominationMetadata.nomineeProfileId, profileId)))
      .limit(1),
    newest(db, topics, topics.createdAt, and(pairTopics, sql<boolean>`lower(trim(coalesce(${topics.title}, ''))) <> ${WPAS}`)),
    commentOn(pairTopics),
    commentOn(and(pairTopics, isWpas)),
    newest(
      db,
      podcastEmbeddedMedia,
      podcastEmbeddedMedia.createdAt,
      and(eq(podcastEmbeddedMedia.showOnNomination, true), eq(podcastEmbeddedMedia.podcastId, podcastId), eq(podcastEmbeddedMedia.nomineeProfileId, profileId)),
    ),
    newest(db, nominationUpdates, nominationUpdates.createdAt, and(eq(nominationUpdates.podcastId, podcastId), eq(nominationUpdates.nomineeProfileId, profileId))),
    newest(db, nominationCatalysts, nominationCatalysts.createdAt, and(eq(nominationCatalysts.podcastId, podcastId), eq(nominationCatalysts.nomineeProfileId, profileId))),
    newest(db, customShareTemplates, customShareTemplates.createdAt, and(eq(customShareTemplates.entityType, "nomination"), eq(customShareTemplates.podcastId, podcastId), eq(customShareTemplates.profileId, profileId))),
    newest(db, nominationSponsors, nominationSponsors.createdAt, and(eq(nominationSponsors.podcastId, podcastId), eq(nominationSponsors.nomineeProfileId, profileId))),
  ]);
  // An empty "What people are saying" topic is not seeded on its own: its comments or the
  // nomination-scoped media are.
  const wp = [wpasComments, wpasMedia].filter((ts): ts is string => !!ts).sort().pop() ?? null;
  return {
    why_this_matters: flag(filled(md?.why), md?.updatedAt),
    tags: flag(arrayHas(md?.tags), md?.updatedAt),
    topics: stamp(tp),
    comments: stamp(cm),
    what_people_are_saying: stamp(wp),
    updates: stamp(up),
    catalysts: stamp(ca),
    custom_share_templates: stamp(cs),
    sponsor: stamp(sp),
  };
}

function flagsFor(db: Db, ref: HubEntityRef): Promise<Record<string, Flag>> {
  if (ref.kind === "podcast") return podcastFlags(db, ref.podcastId!);
  if (ref.kind === "speaker") return speakerFlags(db, ref.profileId!);
  return nominationFlags(db, ref.podcastId!, ref.profileId!);
}

/** One page's checklist: the core, also the product API's `seeding-status` read (no caller to check). */
export async function seedingStatus(db: Db, input: { ref: HubEntityRef }): Promise<HubSeedingStatus> {
  const flags = await flagsFor(db, input.ref);
  // `kind` and `PageType` are the same three values by construction.
  const sections = SEEDING_SECTIONS[input.ref.kind].map((section) => ({ id: section.key, label: section.label, seeded: !!flags[section.key]?.seeded }));
  const timestamps = sections.map((section) => flags[section.id]?.ts).filter((ts): ts is string => typeof ts === "string" && ts.length > 0);
  // Timestamps compare as instants, not strings (timestamptz text can carry different offsets).
  const lastSeededAt = timestamps.length > 0 ? timestamps.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b)) : null;
  return { sections, lastSeededAt };
}

/** The hub's variant: the caller must be a dLogos admin or a manager of the page's podcast. */
export async function hubSeedingStatus(db: Db, input: { ref: HubEntityRef; actor: HubActor }): Promise<HubSeedingStatus> {
  await requireHubRole(db, { actor: input.actor, podcastId: managedPodcastId(input.ref) });
  return seedingStatus(db, input);
}
