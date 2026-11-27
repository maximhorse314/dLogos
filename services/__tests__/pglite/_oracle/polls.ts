// FROZEN ORACLE (2026-10-21, base a5b249f7f): the polls reads before the one-statement builders, kept only so the
// parity test (pollBundles.pglite.ts) proves the new reads return the same bytes. Never import it from app code.
// The poll page's old compositions are at the end: related by the gate's subject, the live counts over the gate's
// and related ids, the viewer's votes over the same ids.
import { and, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { podcastNominationMetadata as pnm, podcasts, pollOptions, polls, pollVotes, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { entityDisplayName, resolvePoll, type RawEntity, type RawOptionRow, type RawPollRow } from "@/services/polls/resolve";
import type { Poll, PollStatus, PollVoter } from "@/services/polls/types";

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

async function readPolls(db: Db, where: SQL | undefined, { limit, voters }: { limit: number; voters: boolean }): Promise<Poll[]> {
  const rows = await db
    .select({
      poll: polls,
      nomination: { id: pnm.id, podcast_id: pnm.podcastId, nominee_profile_id: pnm.nomineeProfileId },
      nominee: person(nominee),
      nominationPodcast: show(nominationPodcast),
      speaker: person(speaker),
      podcast: show(podcast),
    })
    .from(polls)
    .leftJoin(pnm, eq(pnm.id, polls.subjectNominationId))
    .leftJoin(nominee, eq(nominee.id, pnm.nomineeProfileId))
    .leftJoin(nominationPodcast, eq(nominationPodcast.id, pnm.podcastId))
    .leftJoin(speaker, eq(speaker.id, polls.subjectSpeakerId))
    .leftJoin(podcast, eq(podcast.id, polls.subjectPodcastId))
    .where(and(publicStatus, where))
    .orderBy(desc(polls.votesCount), desc(polls.createdAt), polls.id)
    .limit(Math.min(100, Math.max(1, limit)));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.poll.id);
  const options = await db
    .select({ option: pollOptions, optionPodcast: show(optionPodcast), optionProfile: person(optionProfile) })
    .from(pollOptions)
    .leftJoin(optionPodcast, eq(optionPodcast.id, pollOptions.optionPodcastId))
    .leftJoin(optionProfile, eq(optionProfile.id, pollOptions.optionProfileId))
    .where(inArray(pollOptions.pollId, ids));
  const byPoll = new Map<string, RawOptionRow[]>();
  for (const { option: o, optionPodcast: op, optionProfile: of } of options) {
    byPoll.set(o.pollId, [
      ...(byPoll.get(o.pollId) ?? []),
      {
        id: o.id,
        position: o.position,
        label: o.label,
        votes_count: o.votesCount,
        is_winner: o.isWinner,
        option_podcast_id: o.optionPodcastId,
        option_profile_id: o.optionProfileId,
        option_podcast: entity(op),
        option_profile: entity(of),
      },
    ]);
  }
  const resolved = rows.map(({ poll: p, nomination, nominee: n, nominationPodcast: np, speaker: sp, podcast: pc }) => {
    const raw: RawPollRow = {
      id: p.id,
      slug: p.slug,
      kind: p.kind,
      archetype: p.archetype,
      question: p.question,
      stake: p.stake,
      categories: (p.categories ?? []).filter(Boolean),
      status: p.status,
      source: p.source,
      subject_type: p.subjectType ?? "topic",
      votes_count: p.votesCount,
      opened_at: iso(p.openedAt),
      decided_at: iso(p.decidedAt),
      outcome: p.outcome,
      created_at: iso(p.createdAt) ?? p.createdAt,
      nomination: nomination?.id ? { ...nomination, nominee: entity(n), podcast: entity(np) } : null,
      speaker: entity(sp),
      podcast: entity(pc),
      options: byPoll.get(p.id) ?? [],
    };
    return resolvePoll(raw);
  });
  if (voters) {
    const faces = await readVoters(db, ids);
    for (const poll of resolved) poll.voters = faces.get(poll.id) ?? [];
  }
  return resolved;
}

/** Up to `perPoll` real voters per poll, newest first (anonymous votes have no face). */
async function readVoters(db: Db, pollIds: string[], perPoll = 4): Promise<Map<string, PollVoter[]>> {
  const rows = await db
    .select({ pollId: pollVotes.pollId, ...person(profiles) })
    .from(pollVotes)
    .innerJoin(profiles, eq(profiles.id, pollVotes.profileId))
    .where(and(inArray(pollVotes.pollId, pollIds), isNotNull(pollVotes.profileId)))
    .orderBy(desc(pollVotes.createdAt), pollVotes.id)
    .limit(pollIds.length * perPoll * 4);
  const out = new Map<string, PollVoter[]>();
  for (const row of rows) {
    const bucket = out.get(row.pollId) ?? [];
    if (bucket.length >= perPoll || bucket.some((v) => v.id === (row.id as string))) continue;
    const face = row as unknown as RawEntity & { id: string };
    bucket.push({ id: face.id, name: entityDisplayName(face), image: face.image_url ?? null });
    out.set(row.pollId, bucket);
  }
  return out;
}

export type PollSubjectFilter = { type: "podcast" | "speaker" | "nomination"; id: string };

/** Public polls by votes, then newest: the board, or a subject's polls without one poll. */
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
  return readPolls(db, and(bySubject, notThis), { limit, voters: true });
}

/** A public poll by its slug, with its voter faces; null when there is none. */
export async function getPublicPoll(db: Db, slug: string): Promise<Poll | null> {
  const [poll] = await readPolls(db, eq(polls.slug, slug), { limit: 1, voters: true });
  return poll ?? null;
}

/** The live numbers: each poll's votes and each option's, for exactly these polls. */
export async function countPollVotes(db: Db, pollIds: readonly string[]): Promise<Map<string, { votes: number; options: Record<string, number> }>> {
  const ids = Array.from(new Set(pollIds));
  if (ids.length === 0) return new Map();
  const [pollRows, optionRows] = await Promise.all([
    db.select({ id: polls.id, votes: polls.votesCount }).from(polls).where(inArray(polls.id, ids)),
    db.select({ id: pollOptions.id, pollId: pollOptions.pollId, votes: pollOptions.votesCount }).from(pollOptions).where(inArray(pollOptions.pollId, ids)),
  ]);
  const out = new Map(pollRows.map((p) => [p.id, { votes: p.votes, options: {} as Record<string, number> }]));
  for (const o of optionRows) {
    const entry = out.get(o.pollId);
    if (entry) entry.options[o.id] = o.votes;
  }
  return out;
}

export type PollVoterKey = { profileId: string | null; anonId: string | null };

/** The option this voter picked on each of these polls (signed in: by profile; signed out: by anon key). */
export async function getViewerVotes(db: Db, pollIds: readonly string[], voter: PollVoterKey): Promise<Map<string, string>> {
  if ((!voter.profileId && !voter.anonId) || pollIds.length === 0) return new Map();
  const rows = await db
    .select({ pollId: pollVotes.pollId, optionId: pollVotes.optionId })
    .from(pollVotes)
    .where(and(inArray(pollVotes.pollId, [...pollIds]), voter.profileId ? eq(pollVotes.profileId, voter.profileId) : eq(pollVotes.anonId, voter.anonId as string)));
  return new Map(rows.map((r) => [r.pollId, r.optionId]));
}


/** The poll page's related polls before: after the gate, by its resolved subject (none for a topic or an unresolved one). */
export async function relatedOf(db: Db, slug: string): Promise<Poll[]> {
  const poll = await getPublicPoll(db, slug);
  const subject = poll?.subject;
  if (!poll || !subject || subject.type === "topic") return [];
  return listPublicPolls(db, { subject: { type: subject.type, id: subject.id }, excludeId: poll.id, limit: 3 });
}

/** The poll page's ids before: the gate's poll, then its related polls. */
export async function pageIdsOf(db: Db, slug: string): Promise<string[]> {
  const poll = await getPublicPoll(db, slug);
  return poll ? [poll.id, ...(await relatedOf(db, slug)).map((p) => p.id)] : [];
}
