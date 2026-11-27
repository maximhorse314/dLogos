import { and, desc, eq, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { nominationSignatures as ns, podcasts, profiles, topics, topicVotes } from "@/db/schema";
import type { Db } from "@/db/client";
import type {
  PodcastActivity,
  ShowcaseFan,
  ShowcaseNominationKey,
  ShowcasePairTopic,
  ShowcaseQuestion,
  ShowcaseSpeakerQuestion,
  ShowcaseVoteComment,
  SpeakerTotals,
} from "./showcaseTypes";
import { bareHandle, isStaffEmail } from "@/services/profiles/identity";
import { inIds, TEAM_USERNAMES, unique } from "./rows";

/**
 * THE SHOWCASE READS: one Drizzle statement each, over `nomination_signatures` (the vote source),
 * `topics` and `profiles`. They run in the deploy tier (the marketing pages are built at deploy),
 * except `countPodcastActivity` and `getSpeakerTotals`, which a search result asks for per visit.
 * The fan rule is applied in the projection, so no caller can show staff or the house account.
 */

const ROW_BUDGET = 1000;




/** A public signature: `is_public` is true or unset. */
const isPublic = or(sql`${ns.isPublic} is null`, eq(ns.isPublic, true));

type PersonRow = { email: string | null; username: string | null; firstName?: string | null; lastName?: string | null };

/** Words or a face that may stand for "a fan": not staff (their rows are tests), not the house account. */
export function isShowcaseFan(person: PersonRow | null | undefined): boolean {
  if (!person) return true;
  if (TEAM_USERNAMES.includes(String(person.username ?? "").toLowerCase())) return false;
  return !isStaffEmail(person.email);
}

/** A named fan: the fan rule, a name, and not an "Anonymous" placeholder. */
export function toShowcaseFan(row: { id: string; firstName: string | null; lastName: string | null; username: string | null; email: string | null; imageUrl: string | null }): ShowcaseFan | null {
  if (!isShowcaseFan(row)) return null;
  const firstName = (row.firstName ?? "").trim();
  const lastName = (row.lastName ?? "").trim();
  const username = (row.username ?? "").trim();
  const name = [firstName, lastName].filter(Boolean).join(" ") || username;
  if (!name || /^anonymous/i.test(name)) return null;
  return { id: row.id, firstName, lastName, username, name, imageUrl: row.imageUrl?.trim() || null };
}

const fanColumns = {
  id: profiles.id,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  username: profiles.username,
  email: profiles.email,
  imageUrl: profiles.imageUrl,
};

/** The latest public voters with a photo, newest vote first, one entry each (`scan` voters read). */
export async function listRecentPublicVoters(db: Db, { scan }: { scan: number }): Promise<ShowcaseFan[]> {
  const last = sql<string>`max(${ns.createdAt})`;
  const recent = db
    .select({ signerId: ns.signerId, last: last.as("last") })
    .from(ns)
    .where(and(isNotNull(ns.signerId), isPublic))
    .groupBy(ns.signerId)
    .orderBy(desc(last))
    .limit(Math.min(ROW_BUDGET, scan))
    .as("recent");
  const rows = await db
    .select(fanColumns)
    .from(recent)
    .innerJoin(profiles, eq(profiles.id, recent.signerId))
    .where(isNotNull(profiles.imageUrl))
    .orderBy(desc(recent.last), profiles.id);
  return rows.map(toShowcaseFan).filter((f): f is ShowcaseFan => f !== null);
}

const nominationKeyOf = (podcastId: string, nomineeProfileId: string) => `${podcastId}:${nomineeProfileId}`;

/**
 * Each nomination's latest public voters (newest vote first, up to `perKey` read per nomination
 * before the fan rule), keyed `${podcastId}:${nomineeProfileId}`.
 */
export async function listNominationVoters(
  db: Db,
  { keys, perKey }: { keys: readonly ShowcaseNominationKey[]; perKey: number },
): Promise<Map<string, ShowcaseFan[]>> {
  if (keys.length === 0) return new Map();
  const last = sql<string>`max(${ns.createdAt})`;
  const ranked = db
    .select({
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      signerId: ns.signerId,
      last: last.as("last"),
      rank: sql<number>`row_number() over (partition by ${ns.podcastId}, ${ns.nomineeProfileId} order by max(${ns.createdAt}) desc)`.as("rank"),
    })
    .from(ns)
    .where(and(isNotNull(ns.signerId), isPublic, or(...keys.map((k) => and(eq(ns.podcastId, k.podcastId), eq(ns.nomineeProfileId, k.nomineeProfileId))))))
    .groupBy(ns.podcastId, ns.nomineeProfileId, ns.signerId)
    .as("ranked");
  const rows = await db
    .select({ podcastId: ranked.podcastId, nomineeProfileId: ranked.nomineeProfileId, ...fanColumns })
    .from(ranked)
    .innerJoin(profiles, eq(profiles.id, ranked.signerId))
    .where(lte(ranked.rank, Math.max(1, perKey)))
    .orderBy(ranked.podcastId, ranked.nomineeProfileId, desc(ranked.last), profiles.id);
  const out = new Map<string, ShowcaseFan[]>();
  for (const row of rows) {
    const fan = toShowcaseFan(row);
    if (!fan) continue;
    const key = nominationKeyOf(row.podcastId, row.nomineeProfileId);
    out.set(key, [...(out.get(key) ?? []), fan]);
  }
  return out;
}

const upvotes = sql<number>`(select count(*)::int from ${topicVotes} where ${topicVotes.topicId} = ${topics.id})`;
const creator = { creatorEmail: profiles.email, creatorUsername: profiles.username };

/**
 * The newest questions (`scan` of them) with their upvotes: filed by fans (`seeded: false`, the fan
 * rule applied to the author) or drafted by our seeding (`seeded: true`).
 */
export async function listQuestions(db: Db, { seeded, scan }: { seeded: boolean; scan: number }): Promise<ShowcaseQuestion[]> {
  const rows = await db
    .select({ title: topics.title, votes: upvotes, ...creator })
    .from(topics)
    .leftJoin(profiles, eq(profiles.id, topics.creatorId))
    .where(and(eq(topics.type, "question"), seeded ? eq(topics.source, "ai") : ne(topics.source, "ai")))
    .orderBy(desc(topics.createdAt), topics.id)
    .limit(Math.min(ROW_BUDGET, scan));
  return rows
      .filter((row) => seeded || isShowcaseFan({ email: row.creatorEmail, username: row.creatorUsername }))
      .map((row) => ({ title: row.title, votes: Number(row.votes) }));
}

/** Fan-filed topics and questions on (show, guest handle) pairs, newest first, with their upvotes. */
export async function listPairTopics(
  db: Db,
  { podcastIds, handles }: { podcastIds: readonly string[]; handles: readonly string[] },
): Promise<ShowcasePairTopic[]> {
  const at = unique(handles.map(bareHandle)).map((h) => `@${h}`);
  if (at.length === 0 || podcastIds.length === 0) return [];
  const rows = await db
    .select({ podcastId: topics.podcastId, handle: topics.speakerXHandle, type: topics.type, title: topics.title, votes: upvotes, ...creator })
    .from(topics)
    .leftJoin(profiles, eq(profiles.id, topics.creatorId))
    .where(
      and(
        inArray(topics.type, ["question", "statement"]),
        ne(topics.source, "ai"),
        inIds(topics.podcastId, unique(podcastIds)),
        inArray(topics.speakerXHandle, at),
      ),
    )
    .orderBy(desc(topics.createdAt), topics.id)
    .limit(ROW_BUDGET);
  return rows
      .filter((row) => row.podcastId && isShowcaseFan({ email: row.creatorEmail, username: row.creatorUsername }))
      .map((row) => ({
        podcastId: row.podcastId as string,
        handle: bareHandle(row.handle),
        type: row.type === "question" ? ("question" as const) : ("statement" as const),
        title: row.title,
        votes: Number(row.votes),
      }));
}

/** The questions on a speaker's nominations on the given shows, with their upvotes. */
export async function listSpeakerQuestions(
  db: Db,
  { profileId, podcastIds }: { profileId: string; podcastIds: readonly string[] },
): Promise<ShowcaseSpeakerQuestion[]> {
  if (podcastIds.length === 0) return [];
  const rows = await db
    .select({ id: topics.id, podcastId: topics.podcastId, title: topics.title, source: topics.source, votes: upvotes })
    .from(topics)
    .where(and(eq(topics.type, "question"), eq(topics.speakerProfileId, profileId), inIds(topics.podcastId, unique(podcastIds))))
    .orderBy(desc(topics.createdAt), topics.id)
    .limit(500);
  return rows.flatMap((row) =>
      row.podcastId ? [{ id: row.id, podcastId: row.podcastId, title: row.title, filed: row.source !== "ai", votes: Number(row.votes) }] : [],
    );
}

/** The comments fans left with their votes on these nominations, newest first. */
export async function listVoteComments(
  db: Db,
  { podcastIds, nomineeIds }: { podcastIds: readonly string[]; nomineeIds: readonly string[] },
): Promise<ShowcaseVoteComment[]> {
  if (podcastIds.length === 0 || nomineeIds.length === 0) return [];
  const rows = await db
    .select({
      id: ns.id,
      podcastId: ns.podcastId,
      nomineeProfileId: ns.nomineeProfileId,
      comment: ns.comment,
      isPublic: ns.isPublic,
      isFeatured: ns.isFeatured,
      source: ns.source,
      signerEmail: profiles.email,
      signerUsername: profiles.username,
    })
    .from(ns)
    .leftJoin(profiles, eq(profiles.id, ns.signerId))
    .where(and(inIds(ns.podcastId, unique(podcastIds)), inIds(ns.nomineeProfileId, unique(nomineeIds)), isNotNull(ns.comment)))
    .orderBy(desc(ns.createdAt), ns.id)
    .limit(ROW_BUDGET);
  return rows
      .filter((row) => isShowcaseFan({ email: row.signerEmail, username: row.signerUsername }))
      .map((row) => ({
        id: row.id,
        podcastId: row.podcastId,
        nomineeProfileId: row.nomineeProfileId,
        comment: row.comment ?? "",
        isPublic: row.isPublic !== false,
        isFeatured: row.isFeatured === true,
        source: row.source,
      }));
}

/**
 * Votes, shows and distinct fans per speaker (a fan is a signer, or an email without one), over
 * every signature, private ones included: counted, never named.
 */
export async function getSpeakerTotals(db: Db, profileIds: readonly string[]): Promise<Map<string, SpeakerTotals>> {
  const ids = unique(profileIds);
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      profileId: ns.nomineeProfileId,
      votes: sql<number>`count(*)::int`,
      shows: sql<number>`count(distinct ${ns.podcastId})::int`,
      fans: sql<number>`count(distinct coalesce(${ns.signerId}::text, ${ns.email}))::int`,
    })
    .from(ns)
    .where(inIds(ns.nomineeProfileId, ids))
    .groupBy(ns.nomineeProfileId);
  return new Map(rows.map((row) => [row.profileId, { votes: Number(row.votes), shows: Number(row.shows), fans: Number(row.fans) }]));
}

/** Stored category slugs per profile (unnormalized). */
export async function listProfileCategories(db: Db, profileIds: readonly string[]): Promise<Map<string, string[]>> {
  const ids = unique(profileIds);
  if (ids.length === 0) return new Map();
  const rows = await db.select({ id: profiles.id, categories: profiles.categories }).from(profiles).where(inIds(profiles.id, ids));
  return new Map(rows.map((row) => [row.id, (row.categories ?? []).filter(Boolean)]));
}

/**
 * Votes and nominees (over every signature, private ones included), topics and questions per show:
 * three statements for any number of shows.
 */
export async function countPodcastActivity(db: Db, podcastIds: readonly string[]): Promise<Map<string, PodcastActivity>> {
  const ids = unique(podcastIds);
  if (ids.length === 0) return new Map();
  const [votes, topicRows, known] = await Promise.all([
    db
      .select({
        podcastId: ns.podcastId,
        votes: sql<number>`count(*)::int`,
        nominations: sql<number>`count(distinct ${ns.nomineeProfileId})::int`,
      })
      .from(ns)
      .where(inIds(ns.podcastId, ids))
      .groupBy(ns.podcastId),
    db
      .select({
        podcastId: topics.podcastId,
        statements: sql<number>`(count(*) filter (where ${topics.type} = 'statement'))::int`,
        questions: sql<number>`(count(*) filter (where ${topics.type} = 'question'))::int`,
      })
      .from(topics)
      .where(inIds(topics.podcastId, ids))
      .groupBy(topics.podcastId),
    db.select({ id: podcasts.id }).from(podcasts).where(inIds(podcasts.id, ids)),
  ]);
  const out = new Map<string, PodcastActivity>(known.map((p) => [p.id, { votes: 0, nominations: 0, statements: 0, questions: 0 }]));
  for (const row of votes) {
    const entry = out.get(row.podcastId);
    if (entry) Object.assign(entry, { votes: Number(row.votes), nominations: Number(row.nominations) });
  }
  for (const row of topicRows) {
    const entry = row.podcastId ? out.get(row.podcastId) : undefined;
    if (entry) Object.assign(entry, { statements: Number(row.statements), questions: Number(row.questions) });
  }
  return out;
}
