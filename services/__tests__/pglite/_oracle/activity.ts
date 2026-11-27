// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, desc, eq, inArray, isNull, ne, notInArray, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  nominationShares,
  nominationSignatures as ns,
  nominationVideos as nv,
  podcastFavorites,
  podcasts,
  profiles,
  speakerFavorites,
  topicComments,
  topicShares,
  topics,
  topicVotes,
} from "@/db/schema";
import type { Db } from "@/db/client";
import { bareHandle, personName as namedPerson, toHandle } from "@/services/profiles/identity";
import { clamp, daysAgo, inIds, iso, notHidden, toPodcastRef, unique } from "@/services/discovery/rows";
import type { ActivityFilter, ActivityKind, ActivityPage, ActivityQuery, ActivityRow } from "@/services/discovery/types";

/**
 * THE ONE ACTIVITY CORE (service map X6): every feed on the site (the landing's band, the activity
 * dialog, a show's or a nomination's feed, a card's ticker, a fan's own feed, the activity around a
 * speaker) is `listActivity` with a filter. It replaces `get_podcast_activity_feed`,
 * `get_user_activity_feed`, `get_kol_activity_feed` and the Supabase feeds in `globalActivity`,
 * `profileActivity` and `lib/nomination/nominationActivity`.
 *
 * One statement per kind of row, each filtered, keyset-paged and limited in SQL, then merged newest
 * first; one profile read and one show read name what the page holds. Rules every feed shares:
 * - only public votes: a feed names its voters, and a private backer is never named;
 * - an AI-seeded topic is a draft, not fan activity: its creation is in no feed;
 * - nothing on a hidden nomination (`notHidden`: its page is a 404);
 * - a filter key a kind has no column for leaves that kind out (a show's feed has no favorites of a person).
 */

const SEP = "|";

/** An opaque keyset cursor: the last row's timestamp and id. */
export const activityCursor = (row: Pick<ActivityRow, "createdAt" | "rawId">): string => `${row.createdAt}${SEP}${row.rawId}`;

function parseCursor(cursor: string | null | undefined): { at: string; id: string } | null {
  if (!cursor) return null;
  const at = cursor.slice(0, cursor.lastIndexOf(SEP));
  const id = cursor.slice(cursor.lastIndexOf(SEP) + 1);
  return at && id && !Number.isNaN(Date.parse(at)) ? { at, id } : null;
}

const list = (value: string | readonly string[] | undefined): string[] | null =>
  value === undefined ? null : unique(typeof value === "string" ? [value] : [...value]);

/** The raw shape every kind's statement selects. */
interface RawRow {
  id: string;
  createdAt: string | null;
  actorId: string | null;
  sigPublic: boolean | null;
  sigDisplay: string | null;
  sigFirst: string | null;
  sigLast: string | null;
  podcastId: string | null;
  nomineeId: string | null;
  nomineeHandle: string | null;
  topicId: string | null;
  topicTitle: string | null;
  topicType: string | null;
  detail: string | null;
  platform: string | null;
  mediaType: string | null;
}

type Columns = {
  createdAt: SQLWrapper;
  id: SQLWrapper;
  actor: SQLWrapper;
  podcast?: SQLWrapper;
  nominee?: SQLWrapper;
};

interface Source {
  kind: ActivityKind;
  cols: Columns;
  /** The kind's own rule (public only, not AI, approved, …). */
  where: SQL | undefined;
  /** Rows of one page: the select itself, filtered by `where`. */
  read: (where: SQL | undefined, limit: number) => Promise<Partial<RawRow>[]>;
  count: (where: SQL | undefined) => Promise<number>;
}

const blank: Omit<RawRow, "id" | "createdAt"> = {
  actorId: null,
  sigPublic: null,
  sigDisplay: null,
  sigFirst: null,
  sigLast: null,
  podcastId: null,
  nomineeId: null,
  nomineeHandle: null,
  topicId: null,
  topicTitle: null,
  topicType: null,
  detail: null,
  platform: null,
  mediaType: null,
};

const counted = async (rows: Promise<{ n: number }[]>) => Number((await rows)[0]?.n ?? 0);
const n = sql<number>`count(*)::int`;
/** A topic's own pair is not hidden (every row that names a topic). */
const topicVisible = notHidden(topics.podcastId, topics.speakerProfileId);
/** A fan-filed topic: AI-seeded ones are drafts, not activity (an upvote or a comment on one still is). */
const fanTopic = and(or(isNull(topics.source), ne(topics.source, "ai")), topicVisible);
const topicCols = { topicId: topics.id, topicTitle: topics.title, topicType: topics.type, podcastId: topics.podcastId, nomineeId: topics.speakerProfileId, nomineeHandle: topics.speakerXHandle };

/** One entry per kind: its columns for the filter keys, its own rule, its statement. */
function sources(db: Db, kinds: ReadonlySet<ActivityKind>): Source[] {
  const all: Source[] = [
    {
      kind: "vote",
      cols: { createdAt: ns.createdAt, id: ns.id, actor: ns.signerId, podcast: ns.podcastId, nominee: ns.nomineeProfileId },
      where: and(eq(ns.isPublic, true), notHidden(ns.podcastId, ns.nomineeProfileId)),
      read: (where, limit) =>
        db
          .select({
            id: ns.id,
            createdAt: ns.createdAt,
            actorId: ns.signerId,
            sigPublic: ns.isPublic,
            sigDisplay: ns.displayName,
            sigFirst: ns.firstName,
            sigLast: ns.lastName,
            podcastId: ns.podcastId,
            nomineeId: ns.nomineeProfileId,
            nomineeHandle: ns.xHandle,
            detail: ns.comment,
          })
          .from(ns)
          .where(where)
          .orderBy(desc(ns.createdAt), desc(ns.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(ns).where(where)),
    },
    ...(["topic", "question"] as const).map(
      (kind): Source => ({
        kind,
        cols: { createdAt: topics.createdAt, id: topics.id, actor: topics.creatorId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
        where: and(kind === "question" ? eq(topics.type, "question") : ne(topics.type, "question"), fanTopic),
        read: (where, limit) =>
          db
            .select({ id: topics.id, createdAt: topics.createdAt, actorId: topics.creatorId, detail: topics.title, ...topicCols })
            .from(topics)
            .where(where)
            .orderBy(desc(topics.createdAt), desc(topics.id))
            .limit(limit),
        count: (where) => counted(db.select({ n }).from(topics).where(where)),
      }),
    ),
    {
      kind: "video",
      cols: { createdAt: nv.createdAt, id: nv.id, actor: ns.signerId, podcast: nv.podcastId, nominee: nv.nomineeProfileId },
      where: and(eq(nv.status, "ready"), eq(nv.moderationStatus, "approved"), notHidden(nv.podcastId, nv.nomineeProfileId)),
      read: (where, limit) =>
        db
          .select({
            id: nv.id,
            createdAt: nv.createdAt,
            actorId: ns.signerId,
            sigPublic: ns.isPublic,
            sigDisplay: ns.displayName,
            sigFirst: ns.firstName,
            sigLast: ns.lastName,
            podcastId: nv.podcastId,
            nomineeId: nv.nomineeProfileId,
            nomineeHandle: nv.xHandle,
            mediaType: nv.mediaType,
          })
          .from(nv)
          .leftJoin(ns, eq(ns.id, nv.signatureId))
          .where(where)
          .orderBy(desc(nv.createdAt), desc(nv.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(nv).leftJoin(ns, eq(ns.id, nv.signatureId)).where(where)),
    },
    {
      kind: "topic_upvote",
      cols: { createdAt: topicVotes.createdAt, id: topicVotes.id, actor: topicVotes.voterId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      // A topic's author upvotes it on creation; that is not a second action.
      where: and(ne(topicVotes.voterId, topics.creatorId), topicVisible),
      read: (where, limit) =>
        db
          .select({ id: topicVotes.id, createdAt: topicVotes.createdAt, actorId: topicVotes.voterId, ...topicCols })
          .from(topicVotes)
          .innerJoin(topics, eq(topics.id, topicVotes.topicId))
          .where(where)
          .orderBy(desc(topicVotes.createdAt), desc(topicVotes.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(topicVotes).innerJoin(topics, eq(topics.id, topicVotes.topicId)).where(where)),
    },
    {
      kind: "topic_comment",
      cols: { createdAt: topicComments.createdAt, id: topicComments.id, actor: topicComments.authorId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      where: topicVisible,
      read: (where, limit) =>
        db
          .select({ id: topicComments.id, createdAt: topicComments.createdAt, actorId: topicComments.authorId, detail: topicComments.content, ...topicCols })
          .from(topicComments)
          .innerJoin(topics, eq(topics.id, topicComments.topicId))
          .where(where)
          .orderBy(desc(topicComments.createdAt), desc(topicComments.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(topicComments).innerJoin(topics, eq(topics.id, topicComments.topicId)).where(where)),
    },
    {
      kind: "topic_share",
      cols: { createdAt: topicShares.createdAt, id: topicShares.id, actor: topicShares.sharerId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      where: topicVisible,
      read: (where, limit) =>
        db
          .select({ id: topicShares.id, createdAt: topicShares.createdAt, actorId: topicShares.sharerId, platform: topicShares.platform, ...topicCols })
          .from(topicShares)
          .innerJoin(topics, eq(topics.id, topicShares.topicId))
          .where(where)
          .orderBy(desc(topicShares.createdAt), desc(topicShares.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(topicShares).innerJoin(topics, eq(topics.id, topicShares.topicId)).where(where)),
    },
    {
      kind: "nomination_share",
      cols: {
        createdAt: nominationShares.createdAt,
        id: nominationShares.id,
        actor: nominationShares.sharerId,
        podcast: nominationShares.podcastId,
        nominee: nominationShares.nomineeProfileId,
      },
      where: notHidden(nominationShares.podcastId, nominationShares.nomineeProfileId),
      read: (where, limit) =>
        db
          .select({
            id: nominationShares.id,
            createdAt: nominationShares.createdAt,
            actorId: nominationShares.sharerId,
            podcastId: nominationShares.podcastId,
            nomineeId: nominationShares.nomineeProfileId,
            nomineeHandle: nominationShares.xHandle,
            platform: nominationShares.platform,
          })
          .from(nominationShares)
          .where(where)
          .orderBy(desc(nominationShares.createdAt), desc(nominationShares.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(nominationShares).where(where)),
    },
    {
      kind: "podcast_favorite",
      cols: { createdAt: podcastFavorites.createdAt, id: podcastFavorites.id, actor: podcastFavorites.profileId, podcast: podcastFavorites.podcastId },
      where: undefined,
      read: (where, limit) =>
        db
          .select({ id: podcastFavorites.id, createdAt: podcastFavorites.createdAt, actorId: podcastFavorites.profileId, podcastId: podcastFavorites.podcastId })
          .from(podcastFavorites)
          .where(where)
          .orderBy(desc(podcastFavorites.createdAt), desc(podcastFavorites.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(podcastFavorites).where(where)),
    },
    {
      kind: "speaker_favorite",
      // Legacy rows carry only the handle: the person is the profile id, else the handle's profile.
      cols: {
        createdAt: speakerFavorites.createdAt,
        id: speakerFavorites.id,
        actor: speakerFavorites.profileId,
        nominee: sql`coalesce(${speakerFavorites.speakerProfileId}, (select ${profiles.id} from ${profiles} where ${profiles.xHandle} = '@' || lower(regexp_replace(${speakerFavorites.xHandle}, '^@+', '')) limit 1))`,
      },
      where: undefined,
      read: (where, limit) =>
        db
          .select({
            id: speakerFavorites.id,
            createdAt: speakerFavorites.createdAt,
            actorId: speakerFavorites.profileId,
            nomineeId: speakerFavorites.speakerProfileId,
            nomineeHandle: speakerFavorites.xHandle,
            detail: speakerFavorites.comment,
          })
          .from(speakerFavorites)
          .where(where)
          .orderBy(desc(speakerFavorites.createdAt), desc(speakerFavorites.id))
          .limit(limit),
      count: (where) => counted(db.select({ n }).from(speakerFavorites).where(where)),
    },
  ];
  return all.filter((source) => kinds.has(source.kind));
}

/** The kind's filter, or null when a set key has no column on this kind (the kind is left out). */
function filterFor(source: Source, filter: ActivityFilter, excludeActorIds: readonly string[], sinceDays: number | undefined): SQL | undefined | null {
  const parts: (SQL | undefined)[] = [source.where];
  const keys: [string[] | null, SQLWrapper | undefined][] = [
    [list(filter.podcastId as string | readonly string[] | undefined), source.cols.podcast],
    [list(filter.nomineeProfileId as string | readonly string[] | undefined), source.cols.nominee],
    [list(filter.actorProfileId as string | readonly string[] | undefined), source.cols.actor],
  ];
  for (const [ids, column] of keys) {
    if (!ids) continue;
    if (!column) return null;
    parts.push(inIds(column as Parameters<typeof inIds>[0], ids));
  }
  if (excludeActorIds.length) parts.push(or(isNull(source.cols.actor as never), notInArray(source.cols.actor as never, [...excludeActorIds])));
  if (sinceDays) parts.push(sql`${source.cols.createdAt} >= ${daysAgo(sinceDays)}`);
  return and(...parts);
}

type ProfileRow = { id: string; first: string | null; last: string | null; username: string | null; handle: string | null; image: string | null; slug: string | null };

/** "First Last", else the first name, else the username, else "@handle"; null when the profile names nobody. */
function profileName(p: ProfileRow | undefined): string | null {
  if (!p) return null;
  if (p.first && p.last) return `${p.first} ${p.last}`;
  return p.first || p.username || toHandle(p.handle);
}

function actorName(row: RawRow, actor: ProfileRow | undefined): string | null {
  if (row.sigPublic && row.sigDisplay?.trim()) return row.sigDisplay.trim();
  if (row.sigPublic && row.sigFirst?.trim()) return row.sigLast?.trim() ? `${row.sigFirst.trim()} ${row.sigLast.trim()}` : row.sigFirst.trim();
  return profileName(actor);
}

/**
 * THE CORE: one page of activity, newest first. `cursor` is the previous page's `nextCursor`;
 * `withCount` adds the filter's total (every kind counted, the first page only by convention).
 */
export async function listActivity(db: Db, query: ActivityQuery): Promise<ActivityPage> {
  const limit = clamp(query.limit as number);
  const filter = query.filter ?? {};
  const cursor = parseCursor(query.cursor);
  const plans = sources(db, new Set(query.types))
    .map((source) => ({ source, where: filterFor(source, filter, (query.excludeActorIds ?? []) as readonly string[], query.sinceDays) }))
    .filter((plan): plan is { source: Source; where: SQL | undefined } => plan.where !== null);

  const page = (plan: (typeof plans)[number]) =>
    and(
      plan.where,
      cursor
        ? sql`(${plan.source.cols.createdAt} < ${cursor.at}::timestamptz or (${plan.source.cols.createdAt} = ${cursor.at}::timestamptz and ${plan.source.cols.id}::text < ${cursor.id}))`
        : undefined,
    );
  const [pages, counts] = await Promise.all([
    Promise.all(plans.map(async (plan) => (await plan.source.read(page(plan), limit + 1)).map((row) => ({ kind: plan.source.kind, row: { ...blank, ...row } as RawRow })))),
    query.withCount ? Promise.all(plans.map((plan) => plan.source.count(plan.where))) : Promise.resolve(null),
  ]);

  const merged = pages
    .flat()
    .filter((r) => r.row.createdAt)
    .sort((a, b) => Date.parse(b.row.createdAt!) - Date.parse(a.row.createdAt!) || (b.row.id < a.row.id ? -1 : b.row.id > a.row.id ? 1 : 0));
  const kept = merged.slice(0, limit);
  const rows = await project(db, kept);
  return {
    rows,
    nextCursor: merged.length > limit && rows.length ? activityCursor(rows[rows.length - 1]) : null,
    ...(counts ? { total: counts.reduce((sum, c) => sum + c, 0) } : {}),
  };
}

/** Names what the page holds: one profile read (actors, nominees by id and by handle), one show read. */
async function project(db: Db, kept: { kind: ActivityKind; row: RawRow }[]): Promise<ActivityRow[]> {
  if (kept.length === 0) return [];
  const ids = unique(kept.flatMap(({ row }) => [row.actorId, row.nomineeId]));
  const handles = unique(kept.filter(({ row }) => !row.nomineeId).map(({ row }) => toHandle(row.nomineeHandle)));
  const podcastIds = unique(kept.map(({ row }) => row.podcastId));
  const profileCols = {
    id: profiles.id,
    first: profiles.firstName,
    last: profiles.lastName,
    username: profiles.username,
    handle: profiles.xHandle,
    image: profiles.imageUrl,
    slug: profiles.slug,
  };
  const [people, shows] = await Promise.all([
    ids.length || handles.length
      ? db
          .select(profileCols)
          .from(profiles)
          .where(or(ids.length ? inArray(profiles.id, ids) : undefined, handles.length ? inArray(profiles.xHandle, handles) : undefined))
      : Promise.resolve([] as ProfileRow[]),
    podcastIds.length
      ? db.select({ podcastId: podcasts.id, podcastSlug: podcasts.slug, podcastName: podcasts.name, podcastImage: podcasts.imageUrl }).from(podcasts).where(inArray(podcasts.id, podcastIds))
      : Promise.resolve([]),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const byHandle = new Map(people.filter((p) => p.handle).map((p) => [p.handle as string, p]));
  const showById = new Map(shows.map((s) => [s.podcastId, toPodcastRef(s)]));

  return kept.map(({ kind, row }) => {
    const actor = row.actorId ? byId.get(row.actorId) : undefined;
    const nominee = row.nomineeId ? byId.get(row.nomineeId) : byHandle.get(toHandle(row.nomineeHandle) ?? "");
    const handle = bareHandle(nominee?.handle ?? row.nomineeHandle);
    return {
      id: row.id,
      rawId: row.id,
      kind,
      createdAt: iso(row.createdAt) ?? "",
      actor: {
        id: row.actorId,
        name: actorName(row, actor),
        username: actor?.username ?? null,
        xHandle: bareHandle(actor?.handle) || null,
        slug: actor?.slug ?? null,
        imageUrl: actor?.image ?? null,
      },
      podcast: row.podcastId ? (showById.get(row.podcastId) ?? null) : null,
      nominee:
        nominee || handle
          ? {
              id: nominee?.id ?? row.nomineeId ?? null,
              slug: nominee?.slug ?? null,
              xHandle: handle,
              name: nominee ? namedPerson(nominee.first, nominee.last) || null : null,
              imageUrl: nominee?.image ?? null,
            }
          : null,
      topic: row.topicId ? { id: row.topicId, title: row.topicTitle ?? "", type: row.topicType === "question" ? "question" : "topic" } : null,
      detail: row.detail,
      platform: row.platform,
      mediaType: row.mediaType === "audio" ? "audio" : row.mediaType ? "video" : null,
    } satisfies ActivityRow;
  });
}

// ─── The nomination page's feed (services/discovery/feeds.ts `listPodcastActivity`, frozen) ──────
const PODCAST_KINDS: readonly ActivityKind[] = ["vote", "topic", "question", "video"];

export const listPodcastActivity = (
  db: Db,
  { podcastId, nomineeProfileId, types = PODCAST_KINDS, cursor, limit }: { podcastId: string; nomineeProfileId?: string; types?: readonly ActivityKind[]; cursor?: string | null; limit: number },
): Promise<ActivityPage> =>
  listActivity(db, { filter: { podcastId, ...(nomineeProfileId ? { nomineeProfileId } : {}) }, types: types.filter((t) => PODCAST_KINDS.includes(t)), cursor, limit });
