import { and, desc, eq, inArray, is, isNull, ne, notInArray, or, SQL, sql, type SQLWrapper } from "drizzle-orm";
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
import { clamp, daysAgo, inIds, iso, MAX_LIMIT, notHidden, toPodcastRef, unique } from "./rows";
import type { ActivityFilter, ActivityKind, ActivityPage, ActivityQuery, ActivityRow, ActivitySet } from "./types";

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
  /** Rows of one page (a builder): the kind's newest `limit` rows in `uniform` columns, filtered by `where`. */
  read: (where: SQL | undefined, limit: number | SQL) => SQLWrapper;
  /** How many rows `where` holds (a builder: one `n` column). */
  count: (where: SQL | undefined) => SQLWrapper;
}

const RAW_KEYS = [
  "id",
  "createdAt",
  "actorId",
  "sigPublic",
  "sigDisplay",
  "sigFirst",
  "sigLast",
  "podcastId",
  "nomineeId",
  "nomineeHandle",
  "topicId",
  "topicTitle",
  "topicType",
  "detail",
  "platform",
  "mediaType",
] as const satisfies readonly (keyof RawRow)[];

/**
 * A kind's select in the columns every kind shares (`RawRow`, in this order, each aliased by its key):
 * what a kind has no column for is null. The kinds' pages are then one `union all`.
 */
function uniform(fields: Partial<Record<keyof RawRow, SQLWrapper>>) {
  return Object.fromEntries(RAW_KEYS.map((key) => [key, sql`${fields[key] ?? sql.raw(`null::${RAW_TYPES[key]}`)}`.as(key)])) as Record<keyof RawRow, SQL.Aliased>;
}

/** Each shared column's type, for the kinds that have no such column (a union needs one type per column). */
const RAW_TYPES: Record<keyof RawRow, string> = {
  id: "uuid",
  createdAt: "timestamptz",
  actorId: "uuid",
  sigPublic: "boolean",
  sigDisplay: "text",
  sigFirst: "text",
  sigLast: "text",
  podcastId: "uuid",
  nomineeId: "uuid",
  nomineeHandle: "text",
  topicId: "uuid",
  topicTitle: "text",
  topicType: "text",
  detail: "text",
  platform: "text",
  mediaType: "text",
};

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
          .select(
            uniform({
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
            }),
          )
          .from(ns)
          .where(where)
          .orderBy(desc(ns.createdAt), desc(ns.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(ns).where(where),
    },
    ...(["topic", "question"] as const).map(
      (kind): Source => ({
        kind,
        cols: { createdAt: topics.createdAt, id: topics.id, actor: topics.creatorId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
        where: and(kind === "question" ? eq(topics.type, "question") : ne(topics.type, "question"), fanTopic),
        read: (where, limit) =>
          db
            .select(uniform({ id: topics.id, createdAt: topics.createdAt, actorId: topics.creatorId, detail: topics.title, ...topicCols }))
            .from(topics)
            .where(where)
            .orderBy(desc(topics.createdAt), desc(topics.id))
            .limit(limit as number),
        count: (where) => db.select({ n }).from(topics).where(where),
      }),
    ),
    {
      kind: "video",
      cols: { createdAt: nv.createdAt, id: nv.id, actor: ns.signerId, podcast: nv.podcastId, nominee: nv.nomineeProfileId },
      where: and(eq(nv.status, "ready"), eq(nv.moderationStatus, "approved"), notHidden(nv.podcastId, nv.nomineeProfileId)),
      read: (where, limit) =>
        db
          .select(
            uniform({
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
            }),
          )
          .from(nv)
          .leftJoin(ns, eq(ns.id, nv.signatureId))
          .where(where)
          .orderBy(desc(nv.createdAt), desc(nv.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(nv).leftJoin(ns, eq(ns.id, nv.signatureId)).where(where),
    },
    {
      kind: "topic_upvote",
      cols: { createdAt: topicVotes.createdAt, id: topicVotes.id, actor: topicVotes.voterId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      // A topic's author upvotes it on creation; that is not a second action.
      where: and(ne(topicVotes.voterId, topics.creatorId), topicVisible),
      read: (where, limit) =>
        db
          .select(uniform({ id: topicVotes.id, createdAt: topicVotes.createdAt, actorId: topicVotes.voterId, ...topicCols }))
          .from(topicVotes)
          .innerJoin(topics, eq(topics.id, topicVotes.topicId))
          .where(where)
          .orderBy(desc(topicVotes.createdAt), desc(topicVotes.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(topicVotes).innerJoin(topics, eq(topics.id, topicVotes.topicId)).where(where),
    },
    {
      kind: "topic_comment",
      cols: { createdAt: topicComments.createdAt, id: topicComments.id, actor: topicComments.authorId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      where: topicVisible,
      read: (where, limit) =>
        db
          .select(uniform({ id: topicComments.id, createdAt: topicComments.createdAt, actorId: topicComments.authorId, detail: topicComments.content, ...topicCols }))
          .from(topicComments)
          .innerJoin(topics, eq(topics.id, topicComments.topicId))
          .where(where)
          .orderBy(desc(topicComments.createdAt), desc(topicComments.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(topicComments).innerJoin(topics, eq(topics.id, topicComments.topicId)).where(where),
    },
    {
      kind: "topic_share",
      cols: { createdAt: topicShares.createdAt, id: topicShares.id, actor: topicShares.sharerId, podcast: topics.podcastId, nominee: topics.speakerProfileId },
      where: topicVisible,
      read: (where, limit) =>
        db
          .select(uniform({ id: topicShares.id, createdAt: topicShares.createdAt, actorId: topicShares.sharerId, platform: topicShares.platform, ...topicCols }))
          .from(topicShares)
          .innerJoin(topics, eq(topics.id, topicShares.topicId))
          .where(where)
          .orderBy(desc(topicShares.createdAt), desc(topicShares.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(topicShares).innerJoin(topics, eq(topics.id, topicShares.topicId)).where(where),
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
          .select(
            uniform({
              id: nominationShares.id,
              createdAt: nominationShares.createdAt,
              actorId: nominationShares.sharerId,
              podcastId: nominationShares.podcastId,
              nomineeId: nominationShares.nomineeProfileId,
              nomineeHandle: nominationShares.xHandle,
              platform: nominationShares.platform,
            }),
          )
          .from(nominationShares)
          .where(where)
          .orderBy(desc(nominationShares.createdAt), desc(nominationShares.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(nominationShares).where(where),
    },
    {
      kind: "podcast_favorite",
      cols: { createdAt: podcastFavorites.createdAt, id: podcastFavorites.id, actor: podcastFavorites.profileId, podcast: podcastFavorites.podcastId },
      where: undefined,
      read: (where, limit) =>
        db
          .select(uniform({ id: podcastFavorites.id, createdAt: podcastFavorites.createdAt, actorId: podcastFavorites.profileId, podcastId: podcastFavorites.podcastId }))
          .from(podcastFavorites)
          .where(where)
          .orderBy(desc(podcastFavorites.createdAt), desc(podcastFavorites.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(podcastFavorites).where(where),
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
          .select(
            uniform({
              id: speakerFavorites.id,
              createdAt: speakerFavorites.createdAt,
              actorId: speakerFavorites.profileId,
              nomineeId: speakerFavorites.speakerProfileId,
              nomineeHandle: speakerFavorites.xHandle,
              detail: speakerFavorites.comment,
            }),
          )
          .from(speakerFavorites)
          .where(where)
          .orderBy(desc(speakerFavorites.createdAt), desc(speakerFavorites.id))
          .limit(limit as number),
      count: (where) => db.select({ n }).from(speakerFavorites).where(where),
    },
  ];
  return all.filter((source) => kinds.has(source.kind));
}

/** The kind's filter, or null when a set key has no column on this kind (the kind is left out). */
/** A filter key as the statement reads it: one id it resolves (`SQL`), a set it selects (`{ in }`), or ids in hand. */
type FilterIds = string[] | SQL | ActivitySet | null;
const filterIds = (value: string | readonly string[] | SQL | ActivitySet | undefined): FilterIds =>
  value === undefined ? null : is(value, SQL) ? value : typeof value === "object" && "in" in value ? value : list(value as string | readonly string[]);

function filterFor(source: Source, filter: ActivityFilter, excludeActorIds: readonly string[] | SQL, sinceDays: number | undefined): SQL | undefined | null {
  const parts: (SQL | undefined)[] = [source.where];
  const keys: [FilterIds, SQLWrapper | undefined][] = [
    [filterIds(filter.podcastId), source.cols.podcast],
    [filterIds(filter.nomineeProfileId), source.cols.nominee],
    [filterIds(filter.actorProfileId), source.cols.actor],
  ];
  for (const [ids, column] of keys) {
    if (!ids) continue;
    if (!column) return null;
    // One id the statement resolves (a subquery on a slug), a set it selects, or ids in hand.
    parts.push(is(ids, SQL) ? sql`${column} = ${ids}` : "in" in ids ? sql`${column} in (${ids.in})` : inIds(column as Parameters<typeof inIds>[0], ids));
  }
  if (is(excludeActorIds, SQL)) parts.push(sql`(${source.cols.actor} is null or ${source.cols.actor} not in (${excludeActorIds}))`);
  else if (excludeActorIds.length) parts.push(or(isNull(source.cols.actor as never), notInArray(source.cols.actor as never, [...excludeActorIds])));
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

/** A handle as `toHandle` writes it (`@` + trimmed, lowercased, no leading `@`), in SQL; null when empty. */
const toHandleSql = (handle: SQL) => sql`'@' || nullif(lower(regexp_replace(regexp_replace(${handle}, '^\\s+|\\s+$', '', 'g'), '^@+', '')), '')`;

/** The merged page's order: the feed's own (newest by the millisecond, as JavaScript compares them, then id descending). */
const mergedOrder = (t: string) => sql.raw(`date_trunc('milliseconds', ${t}."createdAt") desc, ${t}."id"::text collate "C" desc`);

/**
 * THE CORE: one page of activity, newest first, in ONE statement. Each kind's newest `limit + 1` rows
 * (filtered, keyset-paged and limited on its own index) are merged and cut to the page; only the page's
 * rows are then named (the actor, the nominee by id else by handle, the show). `cursor` is the previous
 * page's `nextCursor`; `withCount` adds the filter's total (every kind counted, the first page only by
 * convention), a scalar sum run once.
 */
export async function listActivity(db: Db, query: ActivityQuery): Promise<ActivityPage> {
  const built = activityQuery(db, query);
  if (!built) return { rows: [], nextCursor: null, ...(query.withCount ? { total: 0 } : {}) };
  const raws = (await built.rows) as unknown as NamedRow[];
  const page = toActivityPage(raws, query);
  return query.withCount ? { ...page, total: raws.length ? Number(raws[0].total) : await countOnly(db, built.total) } : page;
}

/**
 * `listActivity`'s builder (unawaited): the page's `limit + 1` named rows (with the filter's `total` on
 * each when `withCount`) and the total on its own (a scalar the statement runs once), or null when no
 * kind can answer the filter (an empty page, total 0). A bundle reads the rows with `jsonRows(rows,
 * activityRowOrder)` and maps them with `toActivityPage`; the runner awaits them.
 */
export function activityQuery(db: Db, query: ActivityQuery): { rows: SQLWrapper; total: SQL<number> } | null {
  const size = typeof query.limit === "number" ? clamp(query.limit) : sql<number>`least(${MAX_LIMIT}, greatest(1, floor(${query.limit})::int))`;
  // One row past the page tells whether another follows; `exact` reads the page alone.
  const take = query.exact ? size : typeof size === "number" ? size + 1 : sql<number>`(${size} + 1)`;
  const filter = query.filter ?? {};
  const cursor = parseCursor(query.cursor);
  const plans = sources(db, new Set(query.types))
    .map((source) => ({ source, where: filterFor(source, filter, query.excludeActorIds ?? [], query.sinceDays) }))
    .filter((plan): plan is { source: Source; where: SQL | undefined } => plan.where !== null);
  if (plans.length === 0) return null;

  const page = (plan: (typeof plans)[number]) =>
    and(
      plan.where,
      cursor
        ? sql`(${plan.source.cols.createdAt} < ${cursor.at}::timestamptz or (${plan.source.cols.createdAt} = ${cursor.at}::timestamptz and ${plan.source.cols.id}::text < ${cursor.id}))`
        : undefined,
    );
  const perKind = query.perKind ? clamp(query.perKind) : take;
  const kinds = sql.join(
    plans.map((plan) => sql`(select ${plan.source.kind}::text as "kind", b.* from (${plan.source.read(page(plan), perKind)}) b)`),
    sql` union all `,
  );
  const total = sql<number>`(${sql.join(
    plans.map((plan) => sql`(${plan.source.count(plan.where)})`),
    sql` + `,
  )})`;
  const kept = sql`(select * from (${kinds}) u where u."createdAt" is not null order by ${mergedOrder("u")} limit ${take}) k`;
  const rows = db
    .select({
      kind: sql<ActivityKind>`k."kind"`.as("kind"),
      ...(Object.fromEntries(RAW_KEYS.map((key) => [key, sql.raw(`k."${key}"`).as(key)])) as Record<keyof RawRow, SQL.Aliased>),
      actorFound: sql<boolean>`(a.id is not null)`.as("actorFound"),
      actorFirst: sql<string | null>`a.first_name`.as("actorFirst"),
      actorLast: sql<string | null>`a.last_name`.as("actorLast"),
      actorUsername: sql<string | null>`a.username`.as("actorUsername"),
      actorHandle: sql<string | null>`a.x_handle`.as("actorHandle"),
      actorImage: sql<string | null>`a.image_url`.as("actorImage"),
      actorSlug: sql<string | null>`a.slug`.as("actorSlug"),
      nomId: sql<string | null>`coalesce(nid.id, nh.id)`.as("nomId"),
      nomFirst: sql<string | null>`coalesce(nid.first_name, nh.first_name)`.as("nomFirst"),
      nomLast: sql<string | null>`coalesce(nid.last_name, nh.last_name)`.as("nomLast"),
      nomUsername: sql<string | null>`coalesce(nid.username, nh.username)`.as("nomUsername"),
      nomHandle: sql<string | null>`coalesce(nid.x_handle, nh.x_handle)`.as("nomHandle"),
      nomImage: sql<string | null>`coalesce(nid.image_url, nh.image_url)`.as("nomImage"),
      nomSlug: sql<string | null>`coalesce(nid.slug, nh.slug)`.as("nomSlug"),
      showId: sql<string | null>`s.id`.as("showId"),
      showSlug: sql<string | null>`s.slug`.as("showSlug"),
      showName: sql<string | null>`s.name`.as("showName"),
      showImage: sql<string | null>`s.image_url`.as("showImage"),
      ...(query.withCount ? { total: total.as("total") } : {}),
    })
    .from(
      // Each name is an index lookup per page row (lateral, limit 1), never a join over the whole table.
      sql`${kept}
      left join lateral (select * from ${profiles} p where p.id = k."actorId" limit 1) a on true
      left join lateral (select * from ${profiles} p where p.id = k."nomineeId" limit 1) nid on true
      left join lateral (select * from ${profiles} p where k."nomineeId" is null and p.x_handle = ${toHandleSql(sql`k."nomineeHandle"`)} limit 1) nh on true
      left join lateral (select * from ${podcasts} p where p.id = k."podcastId" limit 1) s on true`,
    )
    .orderBy(mergedOrder("k"));
  return { rows, total };
}

/** `activityQuery`'s rows in their order, as a bundle's `jsonRows` reads them (`s`: the subquery). */
export const activityRowOrder = mergedOrder("s");

/**
 * One page from `activityQuery`'s raw rows (awaited or a bundle's JSON): the rows and the next cursor.
 * An `exact` page, or one whose limit the statement computed, is every row it read, with no cursor.
 */
export function toActivityPage(raws: readonly unknown[], query: Pick<ActivityQuery, "limit" | "exact">): { rows: ActivityRow[]; nextCursor: string | null } {
  if (query.exact || typeof query.limit !== "number") return { rows: raws.map(toActivityRow), nextCursor: null };
  const limit = clamp(query.limit);
  const rows = raws.slice(0, limit).map(toActivityRow);
  return { rows, nextCursor: raws.length > limit && rows.length ? activityCursor(rows[rows.length - 1]) : null };
}

/** An empty page carries no total: the count alone (only then). */
async function countOnly(db: Db, total: SQL<number>): Promise<number> {
  const [row] = await db.select({ total: total.as("total") }).from(sql`(select 1) as one`);
  return Number(row?.total ?? 0);
}

type NamedRow = RawRow & {
  kind: ActivityKind;
  actorFound: boolean;
  actorFirst: string | null;
  actorLast: string | null;
  actorUsername: string | null;
  actorHandle: string | null;
  actorImage: string | null;
  actorSlug: string | null;
  nomId: string | null;
  nomFirst: string | null;
  nomLast: string | null;
  nomUsername: string | null;
  nomHandle: string | null;
  nomImage: string | null;
  nomSlug: string | null;
  showId: string | null;
  showSlug: string | null;
  showName: string | null;
  showImage: string | null;
  total?: unknown;
};

/** One named row of `activityQuery` (awaited or from a bundle's JSON) as a feed row (the naming rules: `actorName`, the nominee's handle). */
export function toActivityRow(raw: unknown): ActivityRow {
  return namedToRow(raw as NamedRow);
}

function namedToRow(raw: NamedRow): ActivityRow {
  const row = raw as RawRow;
  const actor: ProfileRow | undefined =
    raw.actorFound && row.actorId
      ? { id: row.actorId, first: raw.actorFirst, last: raw.actorLast, username: raw.actorUsername, handle: raw.actorHandle, image: raw.actorImage, slug: raw.actorSlug }
      : undefined;
  const nominee: ProfileRow | undefined = raw.nomId
    ? { id: raw.nomId, first: raw.nomFirst, last: raw.nomLast, username: raw.nomUsername, handle: raw.nomHandle, image: raw.nomImage, slug: raw.nomSlug }
    : undefined;
  const handle = bareHandle(nominee?.handle ?? row.nomineeHandle);
  return {
    id: row.id,
    rawId: row.id,
    kind: raw.kind,
    createdAt: iso(row.createdAt) ?? "",
    actor: {
      id: row.actorId,
      name: actorName(row, actor),
      username: actor?.username ?? null,
      xHandle: bareHandle(actor?.handle) || null,
      slug: actor?.slug ?? null,
      imageUrl: actor?.image ?? null,
    },
    podcast: raw.showId ? toPodcastRef({ podcastId: raw.showId, podcastSlug: raw.showSlug as string, podcastName: raw.showName as string, podcastImage: raw.showImage }) : null,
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
}
