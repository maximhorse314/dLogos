import { and, desc, eq, inArray, isNotNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { jsonFields, jsonRows, runBundle } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import { podcastNominationMetadata as pnm, podcasts, pollOptions, polls, pollVotes, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { entityDisplayName, resolvePoll, type RawEntity, type RawOptionRow, type RawPollRow } from "./resolve";
import type { Poll, PollStatus, PollVoter } from "./types";

/**
 * THE POLLS ON DRIZZLE: the public reads the App Router pages make (a page of polls, a poll by
 * slug, the voter faces, the viewer's own vote, the live counts) and the vote itself, in one
 * transaction. Rows are shaped as `RawPollRow`, so `resolvePoll` stays the one reading of the
 * four-way subject join. Reads and the vote throw (`AppError` for a refused vote, raw for a failed
 * read); callers run them through `callService`.
 */

/** The statuses anyone may see (a draft or an archived poll is never public). */
export const PUBLIC_STATUSES: PollStatus[] = ["open", "decided"];

const nominee = alias(profiles, "subject_nominee");
const nominationPodcast = alias(podcasts, "subject_nomination_podcast");
const speaker = alias(profiles, "subject_speaker");
const podcast = alias(podcasts, "subject_podcast");
const optionPodcast = alias(podcasts, "option_podcast");
const optionProfile = alias(profiles, "option_profile");

type Cols<K extends string> = Record<K, AnyPgColumn>;
const person = <T extends Cols<"id" | "firstName" | "lastName" | "username" | "slug" | "imageUrl">>(t: T) => ({
  id: t.id,
  first_name: t.firstName,
  last_name: t.lastName,
  username: t.username,
  slug: t.slug,
  image_url: t.imageUrl,
});
const show = <T extends Cols<"id" | "name" | "slug" | "imageUrl">>(t: T) => ({ id: t.id, name: t.name, slug: t.slug, image_url: t.imageUrl });

/** A left-joined entity, or null when the join found none. */
const entity = (row: { id: unknown } | null | undefined): RawEntity | null => (row?.id ? (row as unknown as RawEntity) : null);

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

const publicStatus = inArray(polls.status, PUBLIC_STATUSES);

/** The polls' one order: most votes, then newest, then id (a total order). */
const pollOrder = [desc(polls.votesCount), desc(polls.createdAt), polls.id];

/** Columns under `<prefix>_<key>` (a joined entity's, flat beside the poll's). */
const prefixed = (prefix: string, fields: Record<string, AnyPgColumn>) =>
  Object.fromEntries(Object.entries(fields).map(([key, column]) => [`${prefix}_${key}`, column])) as Record<string, AnyPgColumn>;

const PERSON_KEYS = ["id", "first_name", "last_name", "username", "slug", "image_url"] as const;
const SHOW_KEYS = ["id", "name", "slug", "image_url"] as const;

type Flat = Record<string, unknown>;

/** A prefixed entity's fields, back as the object the nested select returned (null when the join found none). */
const unprefix = (row: Flat, prefix: string, keys: readonly string[]): RawEntity | null =>
  entity(Object.fromEntries(keys.map((key) => [key, row[`${prefix}_${key}`]])) as { id: unknown });

/** Faces per poll, and how many recent real votes the statement reads per poll found to pick them from. */
const FACES_PER_POLL = 4;
const VOTES_READ_PER_POLL = FACES_PER_POLL * 4;

/** A page of public polls is 1 to 100 rows. */
const pageSize = (limit: number) => Math.min(100, Math.max(1, limit));

/**
 * PUBLIC POLLS IN ONE STATEMENT (docs/playbooks/services.md §4): the page of polls (an inner top-N of
 * ids and sort keys over `where`, then the subject joins over those rows only), their options, and
 * the newest real votes across them (the voter faces: `VOTES_READ_PER_POLL` per poll found, a limit the
 * statement computes). The builder of every public poll read: the board, a poll by slug, a subject's
 * other polls, a poll page's related polls.
 */
function pollsBundle(db: Db, where: SQL | undefined, limit: number, extra: Record<string, SQL.Aliased> = {}) {
  const top = db
    .select({ id: polls.id, votes_count: polls.votesCount, created_at: polls.createdAt })
    .from(polls)
    .where(and(publicStatus, where))
    .orderBy(...pollOrder)
    .limit(pageSize(limit))
    .as("top");
  const page = db.$with("page").as(
    db
      .select({
        ...jsonFields({
          id: polls.id,
          slug: polls.slug,
          kind: polls.kind,
          archetype: polls.archetype,
          question: polls.question,
          stake: polls.stake,
          categories: polls.categories,
          status: polls.status,
          source: polls.source,
          subject_type: polls.subjectType,
          votes_count: polls.votesCount,
          opened_at: polls.openedAt,
          decided_at: polls.decidedAt,
          outcome: polls.outcome,
          created_at: polls.createdAt,
          nomination_id: pnm.id,
          nomination_podcast_id: pnm.podcastId,
          nomination_nominee_profile_id: pnm.nomineeProfileId,
          ...prefixed("nominee", person(nominee)),
          ...prefixed("room", show(nominationPodcast)),
          ...prefixed("speaker", person(speaker)),
          ...prefixed("podcast", show(podcast)),
        }),
        n: sql<number>`row_number() over (order by ${top.votes_count} desc, ${top.created_at} desc, ${top.id})`.as("n"),
      })
      .from(top)
      .innerJoin(polls, eq(polls.id, top.id))
      .leftJoin(pnm, eq(pnm.id, polls.subjectNominationId))
      .leftJoin(nominee, eq(nominee.id, pnm.nomineeProfileId))
      .leftJoin(nominationPodcast, eq(nominationPodcast.id, pnm.podcastId))
      .leftJoin(speaker, eq(speaker.id, polls.subjectSpeakerId))
      .leftJoin(podcast, eq(podcast.id, polls.subjectPodcastId)),
  );
  const pageIds = sql`(select ${sql.identifier("id")} from ${page})`;
  const options = db
    .select(
      jsonFields({
        id: pollOptions.id,
        poll_id: pollOptions.pollId,
        position: pollOptions.position,
        label: pollOptions.label,
        votes_count: pollOptions.votesCount,
        is_winner: pollOptions.isWinner,
        option_podcast_id: pollOptions.optionPodcastId,
        option_profile_id: pollOptions.optionProfileId,
        ...prefixed("option_show", show(optionPodcast)),
        ...prefixed("option_person", person(optionProfile)),
      }),
    )
    .from(pollOptions)
    .leftJoin(optionPodcast, eq(optionPodcast.id, pollOptions.optionPodcastId))
    .leftJoin(optionProfile, eq(optionProfile.id, pollOptions.optionProfileId))
    .where(sql`${pollOptions.pollId} in ${pageIds}`);
  // `limit` takes an expression at runtime (Drizzle renders any object); its type says number.
  const votesRead = sql`(select count(*) * ${VOTES_READ_PER_POLL} from ${page})` as unknown as number;
  const recent = db.$with("recent").as(
    db
      .select({
        poll_id: sql`${pollVotes.pollId}`.as("poll_id"),
        at: sql`${pollVotes.createdAt}`.as("at"),
        vote_id: sql`${pollVotes.id}`.as("vote_id"),
        ...jsonFields(person(profiles)),
      })
      .from(pollVotes)
      .innerJoin(profiles, eq(profiles.id, pollVotes.profileId))
      .where(and(sql`${pollVotes.pollId} in ${pageIds}`, isNotNull(pollVotes.profileId)))
      .orderBy(desc(pollVotes.createdAt), pollVotes.id)
      .limit(votesRead),
  );
  const face = (key: string) => sql`${sql.raw(`'${key}'`)}, ${recent}.${sql.identifier(key)}`;
  const voters = sql<Flat[]>`(select coalesce(json_agg(json_build_object(${sql.join(
    ["poll_id", ...PERSON_KEYS].map(face),
    sql`, `,
  )}) order by ${recent}.${sql.identifier("at")} desc, ${recent}.${sql.identifier("vote_id")}), '[]'::json) from ${recent})`;
  return runBundle(db, { polls: jsonRows<Flat>(page, sql`s.n`), options: jsonRows<Flat>(options), voters, ...extra }, [page, recent]);
}

/** The statement's rows as polls: the one reading of the subject join (`resolvePoll`), options by poll, faces deduped. */
function toPolls(raw: { polls: Flat[]; options: Flat[]; voters: Flat[] }): Poll[] {
  const byPoll = new Map<string, RawOptionRow[]>();
  for (const o of raw.options) {
    const pollId = o.poll_id as string;
    byPoll.set(pollId, [
      ...(byPoll.get(pollId) ?? []),
      {
        id: o.id as string,
        position: o.position as number,
        label: o.label as string,
        votes_count: o.votes_count as number,
        is_winner: o.is_winner as boolean,
        option_podcast_id: o.option_podcast_id as string | null,
        option_profile_id: o.option_profile_id as string | null,
        option_podcast: unprefix(o, "option_show", SHOW_KEYS),
        option_profile: unprefix(o, "option_person", PERSON_KEYS),
      },
    ]);
  }
  const faces = new Map<string, PollVoter[]>();
  for (const row of raw.voters) {
    const pollId = row.poll_id as string;
    const bucket = faces.get(pollId) ?? [];
    if (bucket.length >= FACES_PER_POLL || bucket.some((v) => v.id === (row.id as string))) continue;
    const face = row as unknown as RawEntity & { id: string };
    bucket.push({ id: face.id, name: entityDisplayName(face), image: face.image_url ?? null });
    faces.set(pollId, bucket);
  }
  return raw.polls.map((p) => {
    const nomination = p.nomination_id
      ? {
          id: p.nomination_id as string,
          podcast_id: p.nomination_podcast_id as string,
          nominee_profile_id: p.nomination_nominee_profile_id as string,
          nominee: unprefix(p, "nominee", PERSON_KEYS),
          podcast: unprefix(p, "room", SHOW_KEYS),
        }
      : null;
    const row: RawPollRow = {
      id: p.id as string,
      slug: p.slug as string,
      kind: p.kind as string,
      archetype: p.archetype as string,
      question: p.question as string,
      stake: p.stake as string,
      categories: ((p.categories as string[] | null) ?? []).filter(Boolean),
      status: p.status as string,
      source: p.source as string,
      subject_type: (p.subject_type as string | null) ?? "topic",
      votes_count: p.votes_count as number,
      opened_at: iso(p.opened_at as string | null),
      decided_at: iso(p.decided_at as string | null),
      outcome: p.outcome as string | null,
      created_at: iso(p.created_at as string) ?? (p.created_at as string),
      nomination,
      speaker: unprefix(p, "speaker", PERSON_KEYS),
      podcast: unprefix(p, "podcast", SHOW_KEYS),
      options: byPoll.get(p.id as string) ?? [],
    };
    const poll = resolvePoll(row);
    poll.voters = faces.get(poll.id) ?? [];
    return poll;
  });
}

async function readPolls(db: Db, where: SQL | undefined, limit: number): Promise<Poll[]> {
  return toPolls((await pollsBundle(db, where, limit)) as { polls: Flat[]; options: Flat[]; voters: Flat[] });
}

export type PollSubjectFilter = { type: "podcast" | "speaker" | "nomination"; id: string };

/** Public polls by votes, then newest: the board, or a subject's polls without one poll. One statement. */
export async function listPublicPolls(
  db: Db,
  { subject, excludeId, limit }: { subject?: PollSubjectFilter; excludeId?: string; limit: number },
): Promise<Poll[]> {
  const bySubject = subject
    ? subject.type === "podcast"
      ? eq(polls.subjectPodcastId, subject.id)
      : subject.type === "speaker"
        ? eq(polls.subjectSpeakerId, subject.id)
        : eq(polls.subjectNominationId, subject.id)
    : undefined;
  const notThis = excludeId ? sql`${polls.id} <> ${excludeId}` : undefined;
  return readPolls(db, and(bySubject, notThis), limit);
}

/** A public poll by its slug, with its voter faces; null when there is none. One statement. */
export async function getPublicPoll(db: Db, slug: string): Promise<Poll | null> {
  return (await getPublicPollWith(db, slug, {})).poll;
}

/**
 * `getPublicPoll` with a caller's columns in the same statement (the og chain's CTA config beside the
 * poll, `services/shareCards` `resolvePage`): one statement; each column comes back raw under its key.
 */
export async function getPublicPollWith<K extends string>(
  db: Db,
  slug: string,
  extra: Record<K, SQL.Aliased>,
): Promise<{ poll: Poll | null; extra: Record<K, unknown> }> {
  const raw = (await pollsBundle(db, eq(polls.slug, slug), 1, extra)) as { polls: Flat[]; options: Flat[]; voters: Flat[] } & Record<K, unknown>;
  const [poll] = toPolls(raw);
  return { poll: poll ?? null, extra: raw };
}

/** The most related polls a poll's page shows. */
export const RELATED_POLLS_LIMIT = 3;

const sourcePoll = alias(polls, "source_poll");

/**
 * The other public polls on the subject of the public poll with this slug, its subject resolved inside
 * the statement (on the unique slug index, each run once), so a poll's page reads them without waiting
 * for the poll. A topic poll has none (no subject column matches).
 */
function relatedToSlug(db: Db, slug: string): SQL {
  const source = (column: AnyPgColumn) =>
    db.select({ id: column }).from(sourcePoll).where(and(eq(sourcePoll.slug, slug), inArray(sourcePoll.status, PUBLIC_STATUSES)));
  return sql`(${or(
    eq(polls.subjectNominationId, source(sourcePoll.subjectNominationId)),
    eq(polls.subjectSpeakerId, source(sourcePoll.subjectSpeakerId)),
    eq(polls.subjectPodcastId, source(sourcePoll.subjectPodcastId)),
  )}) and ${polls.slug} <> ${slug}`;
}

/**
 * A poll page's related polls by the poll's slug, in one statement: up to `RELATED_POLLS_LIMIT` other
 * public polls on its subject, by votes then newest. None when the subject is not a named entity
 * (`resolvePoll` finds none: the page shows no related polls for it).
 */
export async function listRelatedPolls(db: Db, slug: string, limit = RELATED_POLLS_LIMIT): Promise<Poll[]> {
  return (await readPolls(db, relatedToSlug(db, slug), limit)).filter((p) => p.subject);
}

/** The ids a poll's page shows numbers for, as a subquery: the public poll with this slug and its related polls. */
function pollPageIds(db: Db, slug: string) {
  const related = db.select({ id: polls.id }).from(polls).where(and(publicStatus, relatedToSlug(db, slug))).orderBy(...pollOrder).limit(RELATED_POLLS_LIMIT);
  return db.select({ id: polls.id }).from(polls).where(and(publicStatus, or(eq(polls.slug, slug), inArray(polls.id, related))));
}

/**
 * The board's ids by the board's own rule (`listPublicPolls` with no subject: the top `limit` public polls by votes,
 * then newest), as a subquery, so the board's live numbers need not wait for the board's read to learn them.
 */
function boardIds(db: Db, limit: number) {
  return db.select({ id: polls.id }).from(polls).where(publicStatus).orderBy(...pollOrder).limit(pageSize(limit));
}

/** Poll ids in hand, or a subquery that selects them (a page's, by its slug; the board's, by its rule). */
type PollIds = readonly string[] | SQLWrapper;
const inIds = (column: AnyPgColumn, ids: PollIds) => (isIdList(ids) ? inArray(column, [...ids]) : inArray(column, ids));
const isIdList = (ids: PollIds): ids is readonly string[] => Array.isArray(ids);

export type PollCounts = Map<string, { votes: number; options: Record<string, number> }>;

/** Each poll's votes and each option's (in position order), one row per poll. */
function pollCountsQuery(db: Db, ids: PollIds) {
  const options = sql<Record<string, number>>`coalesce(json_object_agg(${pollOptions.id}, ${pollOptions.votesCount} order by ${pollOptions.position}) filter (where ${pollOptions.id} is not null), '{}'::json)`;
  return db
    .select({ id: polls.id, votes: polls.votesCount, options: options.as("options") })
    .from(polls)
    .leftJoin(pollOptions, eq(pollOptions.pollId, polls.id))
    .where(inIds(polls.id, ids))
    .groupBy(polls.id);
}

const toCounts = (rows: Array<{ id: string; votes: number; options: Record<string, number> }>): PollCounts =>
  new Map(rows.map((r) => [r.id, { votes: r.votes, options: r.options }]));

/** The live numbers: each poll's votes and each option's, for exactly these polls. One statement. */
export async function countPollVotes(db: Db, pollIds: readonly string[]): Promise<PollCounts> {
  const ids = Array.from(new Set(pollIds));
  if (ids.length === 0) return new Map();
  return toCounts(await pollCountsQuery(db, ids));
}

/**
 * The /polls board's live numbers by the board's rule (its top `limit` public polls now), in one statement. Within the
 * day the live top can differ from the board built at deploy: a card the live top no longer holds keeps its built counts.
 */
export async function countPollBoardVotes(db: Db, limit: number): Promise<PollCounts> {
  return toCounts(await pollCountsQuery(db, boardIds(db, limit)));
}

/** A poll page's live numbers by its slug (the poll's and its related polls'), in one statement. */
export async function countPollPageVotes(db: Db, slug: string): Promise<PollCounts> {
  return toCounts(await pollCountsQuery(db, pollPageIds(db, slug)));
}

export type PollVoterKey = { profileId: string | null; anonId: string | null };

function viewerVotesQuery(db: Db, ids: PollIds, voter: PollVoterKey) {
  return db
    .select({ pollId: pollVotes.pollId, optionId: pollVotes.optionId })
    .from(pollVotes)
    .where(and(inIds(pollVotes.pollId, ids), voter.profileId ? eq(pollVotes.profileId, voter.profileId) : eq(pollVotes.anonId, voter.anonId as string)));
}

/** The option this voter picked on each of these polls (signed in: by profile; signed out: by anon key). */
export async function getViewerVotes(db: Db, pollIds: readonly string[], voter: PollVoterKey): Promise<Map<string, string>> {
  if ((!voter.profileId && !voter.anonId) || pollIds.length === 0) return new Map();
  return new Map((await viewerVotesQuery(db, pollIds, voter)).map((r) => [r.pollId, r.optionId]));
}

/** A signed-in viewer's own votes on a poll's page (the poll and its related polls) by its slug, in one statement. */
export async function getPollPageViewerVotes(db: Db, slug: string, profileId: string): Promise<Map<string, string>> {
  return new Map((await viewerVotesQuery(db, pollPageIds(db, slug), { profileId, anonId: null })).map((r) => [r.pollId, r.optionId]));
}

export interface CastVote {
  pollId: string;
  optionId: string;
  profileId: string | null;
  anonId: string | null;
}

/**
 * One vote, in one transaction: the option must belong to the poll and the poll must be open;
 * a second vote by the same voter is not an error (their first choice stands, `recorded: false`).
 * The counters are kept by the `poll_votes_sync_counts` trigger. Exactly one voter key
 * (`poll_no_voter`); `poll_option_mismatch`, `poll_closed`.
 */
export async function castVote(db: Db, input: CastVote): Promise<{ recorded: boolean; optionId: string }> {
  if (!input.profileId === !input.anonId) throw new AppError("poll_no_voter");
  return db.transaction(async (tx) => {
    const [option] = await tx
      .select({ status: polls.status })
      .from(pollOptions)
      .innerJoin(polls, eq(polls.id, pollOptions.pollId))
      .where(and(eq(pollOptions.id, input.optionId), eq(pollOptions.pollId, input.pollId)))
      .limit(1);
    if (!option) throw new AppError("poll_option_mismatch", { details: { pollId: input.pollId, optionId: input.optionId } });
    if (option.status !== "open") throw new AppError("poll_closed", { details: { pollId: input.pollId } });
    const inserted = await tx
      .insert(pollVotes)
      .values({ pollId: input.pollId, optionId: input.optionId, profileId: input.profileId, anonId: input.anonId })
      .onConflictDoNothing()
      .returning({ id: pollVotes.id });
    if (inserted.length > 0) return { recorded: true, optionId: input.optionId };
    const [existing] = await tx
      .select({ optionId: pollVotes.optionId })
      .from(pollVotes)
      .where(and(eq(pollVotes.pollId, input.pollId), or(input.profileId ? eq(pollVotes.profileId, input.profileId) : undefined, input.anonId ? eq(pollVotes.anonId, input.anonId) : undefined)))
      .limit(1);
    return { recorded: false, optionId: existing?.optionId ?? input.optionId };
  });
}
