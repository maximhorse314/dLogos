import { randomUUID } from "crypto";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationSignatures as ns, podcastNominationMetadata as pnm, podcasts, pollOptions, polls, profiles } from "@/db/schema";
import { normalizeCategorySlugs } from "@/constants/categories";
import type { PollGenerate } from "@/schemas/seeding";
import { personName } from "@/services/profiles/identity";
import { nameIs } from "@/services/profiles/names";
import { pollSlug } from "./slug";

/**
 * POLL GENERATION'S DATA (ops-runner's `polls-generate` job runs the models; everything it reads or
 * writes is here): pick REAL subjects before any model is involved, give the model the entities it
 * may name, and write what it produced.
 *
 * Choosing the subject first is the whole design: asking a model "what is trending?" produces polls
 * about people and shows we do not have, and a model asked to satisfy a NOT NULL subject will invent
 * one. The foreign key is in hand before a token is spent.
 */

export type PollSubjectType = "nomination" | "speaker" | "podcast";

export interface PollCandidate {
  subjectType: PollSubjectType;
  /** The FK value for the matching polls.subject_* column. */
  subjectId: string;
  /**
   * WHO OR WHAT the poll is about, independent of which FK column carries it: `profile:<id>` or
   * `podcast:<id>`. A person reachable both as a nomination and as a speaker is ONE subject, so
   * everything that asks "do we already have a poll about this?" asks it of this key.
   */
  identity: string;
  name: string;
  /** Grounding for the prompt: who/what this is, in one line. */
  context: string;
  podcastId?: string;
  podcastName?: string;
  /** Recent signatures, for ordering and for the min-votes floor. */
  momentum: number;
  /** The subject's own categories, normalized: the fallback when generation returns none the registry knows. */
  categories: string[];
}

export const profileIdentity = (profileId: string) => `profile:${profileId}`;
export const podcastIdentity = (podcastId: string) => `podcast:${podcastId}`;

/** What already has an open poll, resolved once per run rather than per candidate. */
export interface OpenSubjectIndex {
  /** Identity keys carrying an open poll. */
  identities: Set<string>;
  /** podcast_id → open polls about that show, counting its nominations. */
  byShow: Map<string, number>;
}

export const emptyOpenSubjects = (): OpenSubjectIndex => ({ identities: new Set(), byShow: new Map() });

export interface CandidateQuery {
  windowDays: number;
  minVotes: number;
  maxOpenPerShow: number;
  limit: number;
  /** Loaded once by the run; every pool filters against the same picture. */
  openSubjects: OpenSubjectIndex;
}

/** `categories` holds slugs, stored labels and off-registry junk, so it is guarded before normalizing. */
function categoriesOf(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return normalizeCategorySlugs(raw.filter((x): x is string => typeof x === "string"));
}

const since = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/**
 * Every open poll, reduced to what it is ABOUT: one query for the whole run. A nomination-subject
 * poll resolves through its metadata row to the person (the same key as a speaker poll about them)
 * and also counts toward its show, which "max open per show" exists to stop flooding the index.
 */
export async function loadOpenPollSubjects(db: Db): Promise<OpenSubjectIndex> {
  const rows = await db
    .select({ speakerId: polls.subjectSpeakerId, podcastId: polls.subjectPodcastId, nominationPodcastId: pnm.podcastId, nomineeProfileId: pnm.nomineeProfileId })
    .from(polls)
    .leftJoin(pnm, eq(pnm.id, polls.subjectNominationId))
    .where(eq(polls.status, "open"));
  const index = emptyOpenSubjects();
  const bump = (podcastId: string | null) => {
    if (podcastId) index.byShow.set(podcastId, (index.byShow.get(podcastId) ?? 0) + 1);
  };
  for (const row of rows) {
    if (row.speakerId) index.identities.add(profileIdentity(row.speakerId));
    if (row.podcastId) {
      index.identities.add(podcastIdentity(row.podcastId));
      bump(row.podcastId);
    }
    if (row.nomineeProfileId) index.identities.add(profileIdentity(row.nomineeProfileId));
    bump(row.nominationPodcastId);
  }
  return index;
}

/**
 * The nomination's metadata row (the poll's subject), created when missing. Its unique key still
 * includes the X handle, so an X-less nominee has none and is skipped (null), never given a
 * fabricated one; a failed insert is null too, so one unpollable nomination cannot fail a run.
 */
async function nominationMetadataId(db: Db, podcastId: string, profileId: string): Promise<string | null> {
  const [found] = await db.select({ id: pnm.id }).from(pnm).where(and(eq(pnm.podcastId, podcastId), eq(pnm.nomineeProfileId, profileId))).limit(1);
  if (found) return found.id;
  const [person] = await db.select({ xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!person?.xHandle) return null;
  try {
    const [made] = await db.insert(pnm).values({ podcastId, nomineeProfileId: profileId, xHandle: person.xHandle }).returning({ id: pnm.id });
    return made?.id ?? null;
  } catch {
    return null;
  }
}

/** Nominations with signatures inside the window, most active first, without an open poll. */
export async function listNominationCandidates(db: Db, q: CandidateQuery): Promise<PollCandidate[]> {
  const n = count();
  const ranked = await db
    .select({ podcastId: ns.podcastId, profileId: ns.nomineeProfileId, n })
    .from(ns)
    .where(gte(ns.createdAt, since(q.windowDays)))
    .groupBy(ns.podcastId, ns.nomineeProfileId)
    .having(gte(n, q.minVotes))
    .orderBy(desc(n))
    .limit(q.limit * 4);
  if (ranked.length === 0) return [];

  const [people, shows] = await Promise.all([
    db.select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio }).from(profiles).where(inArray(profiles.id, Array.from(new Set(ranked.map((r) => r.profileId))))),
    db.select({ id: podcasts.id, name: podcasts.name, categories: podcasts.categories }).from(podcasts).where(inArray(podcasts.id, Array.from(new Set(ranked.map((r) => r.podcastId))))),
  ]);
  const personById = new Map(people.map((p) => [p.id, p]));
  const showById = new Map(shows.map((p) => [p.id, p]));

  const out: PollCandidate[] = [];
  for (const r of ranked) {
    const person = personById.get(r.profileId);
    const show = showById.get(r.podcastId);
    const name = person ? personName(person.firstName, person.lastName) : "";
    if (!name || !show?.name) continue;
    if ((q.openSubjects.byShow.get(r.podcastId) ?? 0) >= q.maxOpenPerShow) continue;
    // The person, not the nomination row: they may already carry an open poll as a speaker.
    const identity = profileIdentity(r.profileId);
    if (q.openSubjects.identities.has(identity)) continue;
    const subjectId = await nominationMetadataId(db, r.podcastId, r.profileId);
    if (!subjectId) continue;
    out.push({
      subjectType: "nomination",
      subjectId,
      identity,
      name,
      context: `${name} is nominated on ${show.name}. ${person?.bio ?? ""}`.trim(),
      podcastId: r.podcastId,
      podcastName: show.name,
      momentum: Number(r.n),
      // A nomination is a person in a room; the room's taxonomy is the honest fallback.
      categories: categoriesOf(show.categories),
    });
    if (out.length >= q.limit) break;
  }
  return out;
}

/** Speakers with recent vote velocity across any show. */
export async function listSpeakerCandidates(db: Db, q: CandidateQuery): Promise<PollCandidate[]> {
  const n = count();
  const ranked = await db
    .select({ profileId: ns.nomineeProfileId, n })
    .from(ns)
    .where(gte(ns.createdAt, since(q.windowDays)))
    .groupBy(ns.nomineeProfileId)
    .having(gte(n, q.minVotes))
    .orderBy(desc(n))
    .limit(q.limit * 4);
  if (ranked.length === 0) return [];
  const people = await db
    .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, bio: profiles.bio, categories: profiles.categories })
    .from(profiles)
    .where(inArray(profiles.id, ranked.map((r) => r.profileId)));
  const byId = new Map(people.map((p) => [p.id, p]));

  const out: PollCandidate[] = [];
  for (const r of ranked) {
    const person = byId.get(r.profileId);
    const name = person ? personName(person.firstName, person.lastName) : "";
    if (!name) continue;
    const identity = profileIdentity(r.profileId);
    if (q.openSubjects.identities.has(identity)) continue;
    out.push({
      subjectType: "speaker",
      subjectId: r.profileId,
      identity,
      name,
      context: `${name}. ${person?.bio ?? ""}`.trim(),
      momentum: Number(r.n),
      categories: categoriesOf(person?.categories),
    });
    if (out.length >= q.limit) break;
  }
  return out;
}

/** Shows with recent nomination activity. */
export async function listPodcastCandidates(db: Db, q: CandidateQuery): Promise<PollCandidate[]> {
  const n = count();
  const ranked = await db
    .select({ podcastId: ns.podcastId, n })
    .from(ns)
    .where(gte(ns.createdAt, since(q.windowDays)))
    .groupBy(ns.podcastId)
    .having(gte(n, q.minVotes))
    .orderBy(desc(n))
    .limit(q.limit * 4);
  if (ranked.length === 0) return [];
  const shows = await db
    .select({ id: podcasts.id, name: podcasts.name, description: podcasts.description, categories: podcasts.categories })
    .from(podcasts)
    .where(inArray(podcasts.id, ranked.map((r) => r.podcastId)));
  const byId = new Map(shows.map((p) => [p.id, p]));

  const out: PollCandidate[] = [];
  for (const r of ranked) {
    const show = byId.get(r.podcastId);
    if (!show?.name) continue;
    const identity = podcastIdentity(r.podcastId);
    if (q.openSubjects.identities.has(identity)) continue;
    if ((q.openSubjects.byShow.get(r.podcastId) ?? 0) >= q.maxOpenPerShow) continue;
    out.push({
      subjectType: "podcast",
      subjectId: r.podcastId,
      identity,
      name: show.name,
      context: `${show.name}. ${(show.description ?? "").slice(0, 400)}`.trim(),
      podcastId: r.podcastId,
      podcastName: show.name,
      momentum: Number(r.n),
      categories: categoriesOf(show.categories),
    });
    if (out.length >= q.limit) break;
  }
  return out;
}

/**
 * Weighted interleave of the three pools, respecting the configured mix, deduplicated by identity
 * (the same person is legitimately in the nomination and the speaker pool; whichever the
 * round-robin reaches first wins, the other is dropped). A starved pool never blocks the run: the
 * others fill the quota. Pure.
 */
export function mixCandidates(pools: Record<PollSubjectType, PollCandidate[]>, mix: Record<PollSubjectType, number>, total: number): PollCandidate[] {
  const seen = new Set<string>();
  const order: PollSubjectType[] = ["nomination", "speaker", "podcast"];
  const want: Record<PollSubjectType, number> = { nomination: 0, speaker: 0, podcast: 0 };
  const sum = order.reduce((acc, k) => acc + Math.max(mix[k] ?? 0, 0), 0) || 1;
  for (const k of order) want[k] = Math.round((Math.max(mix[k] ?? 0, 0) / sum) * total);

  const out: PollCandidate[] = [];
  const cursors: Record<PollSubjectType, number> = { nomination: 0, speaker: 0, podcast: 0 };
  while (out.length < total) {
    let progressed = false;
    for (const k of order) {
      if (out.length >= total) break;
      const taken = out.filter((c) => c.subjectType === k).length;
      const pool = pools[k];
      if (taken >= want[k] && out.length < total && cursors[k] >= pool.length) continue;
      const next = pool[cursors[k]];
      if (!next) continue;
      cursors[k] += 1;
      progressed = true;
      if (seen.has(next.identity)) continue;
      seen.add(next.identity);
      out.push(next);
    }
    if (!progressed) break;
  }
  return out.slice(0, total);
}

/**
 * The entities the model may name in the options, so it cannot invent one: for a show, guests
 * already nominated on it; for a person, the shows with the most nominations.
 */
export async function pollOptionPool(db: Db, candidate: Pick<PollCandidate, "subjectType" | "podcastId">): Promise<string> {
  if (candidate.subjectType === "podcast" && candidate.podcastId) {
    const nominees = await db
      .selectDistinct({ id: ns.nomineeProfileId })
      .from(ns)
      .where(eq(ns.podcastId, candidate.podcastId))
      .limit(25);
    if (nominees.length === 0) return "";
    const people = await db.select({ firstName: profiles.firstName, lastName: profiles.lastName }).from(profiles).where(inArray(profiles.id, nominees.map((r) => r.id)));
    return people.map((p) => personName(p.firstName, p.lastName)).filter(Boolean).join(", ");
  }
  // Most nominated first. (The ops-runner copy ordered by a `nominations_count` column podcasts does
  // not have, so its read failed and every person poll ran with an empty pool.)
  const votes = count(ns.id);
  const shows = await db.select({ name: podcasts.name, votes }).from(podcasts).innerJoin(ns, eq(ns.podcastId, podcasts.id)).groupBy(podcasts.id, podcasts.name).orderBy(desc(votes)).limit(20);
  return shows.map((p) => p.name).filter(Boolean).join(", ");
}

/** A person an option names, by their name as people write it (first and last, else the first name). */
async function personNamed(db: Db, wanted: string): Promise<string | null> {
  const tokens = wanted.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  if (tokens.length >= 2) {
    const [hit] = await db.select({ id: profiles.id }).from(profiles).where(nameIs(tokens[0], tokens[tokens.length - 1])).limit(1);
    if (hit) return hit.id;
  }
  const [hit] = await db.select({ id: profiles.id }).from(profiles).where(nameIs(tokens[0])).limit(1);
  return hit?.id ?? null;
}

/** A show by its exact name, any case: `idx_podcasts_name_lower`. */
async function showNamed(db: Db, wanted: string): Promise<string | null> {
  const [hit] = await db.select({ id: podcasts.id }).from(podcasts).where(eq(sql`lower(${podcasts.name})`, sql`lower(${wanted})`)).limit(1);
  return hit?.id ?? null;
}

export interface PollOptionLink {
  label: string;
  position: number;
  optionProfileId: string | null;
  optionPodcastId: string | null;
}

/**
 * What the options name, linked to real rows where they can be: an option that names a person or a
 * show links to their page. One that claimed to be an entity and matched nothing flags the poll
 * `needs_link` (the admin's Link action); a plain descriptive option is not missing anything.
 */
export async function linkPollOptions(db: Db, poll: Pick<PollGenerate, "options">): Promise<{ options: PollOptionLink[]; needsLink: boolean }> {
  const options: PollOptionLink[] = [];
  let needsLink = false;
  for (let i = 0; i < poll.options.length; i++) {
    const o = poll.options[i];
    const wanted = o.entity?.name ?? o.label;
    let optionProfileId: string | null = null;
    let optionPodcastId: string | null = null;
    if (o.entity?.type === "podcast" || (!o.entity && /podcast|show/i.test(o.label))) {
      optionPodcastId = await showNamed(db, wanted);
    } else if (o.entity?.type === "speaker") {
      optionProfileId = await personNamed(db, wanted);
    } else if (o.entity?.type !== "cause") {
      // No hint: a show, then a person, before giving up.
      optionPodcastId = await showNamed(db, wanted);
      if (!optionPodcastId) optionProfileId = await personNamed(db, wanted);
    }
    if (o.entity && o.entity.type !== "cause" && !optionProfileId && !optionPodcastId) needsLink = true;
    options.push({ label: o.label, position: i, optionProfileId, optionPodcastId });
  }
  return { options, needsLink };
}

export interface NewPoll {
  candidate: Pick<PollCandidate, "subjectType" | "subjectId">;
  poll: PollGenerate;
  archetypeKey: string;
  categories: string[];
  generationId: string;
  autoPublish: boolean;
  requireLinkedOptions: boolean;
  modelMeta: Record<string, unknown>;
}

/**
 * A generated poll and its options, in one transaction (a poll with no options is unanswerable,
 * so neither row survives alone). Held as a draft only when the operator asked for it: unpublished
 * by setting, or an unlinked option while linked options are required. The slug is minted here,
 * once, and never rewritten.
 */
export async function createPoll(db: Db, input: NewPoll): Promise<{ id: string; slug: string; status: string; needsLink: boolean }> {
  const { options, needsLink } = await linkPollOptions(db, input.poll);
  const status = !input.autoPublish || (input.requireLinkedOptions && needsLink) ? "draft" : "open";
  const subject =
    input.candidate.subjectType === "nomination"
      ? { subjectNominationId: input.candidate.subjectId }
      : input.candidate.subjectType === "speaker"
        ? { subjectSpeakerId: input.candidate.subjectId }
        : { subjectPodcastId: input.candidate.subjectId };
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(polls)
      .values({
        ...subject,
        slug: pollSlug(input.poll.question, randomUUID()),
        kind: input.poll.kind,
        archetype: input.archetypeKey,
        question: input.poll.question,
        stake: input.poll.stake,
        categories: input.categories,
        status,
        openedAt: status === "open" ? new Date().toISOString() : null,
        source: "ai",
        generationId: input.generationId,
        evidence: input.poll.evidence,
        modelMeta: input.modelMeta,
        needsLink,
      })
      .returning({ id: polls.id, slug: polls.slug, status: polls.status });
    await tx.insert(pollOptions).values(options.map((o) => ({ pollId: row.id, position: o.position, label: o.label, optionProfileId: o.optionProfileId, optionPodcastId: o.optionPodcastId })));
    return { ...row, needsLink };
  });
}

/** How many polls are open right now (the cap a generation run stops at). */
export async function countOpenPolls(db: Db): Promise<number> {
  const [row] = await db.select({ n: count() }).from(polls).where(eq(polls.status, "open"));
  return Number(row?.n ?? 0);
}

/** The archetypes open polls use, so the picker can favour what is missing. */
export async function listOpenArchetypes(db: Db): Promise<string[]> {
  const rows = await db.select({ archetype: polls.archetype }).from(polls).where(eq(polls.status, "open"));
  return rows.map((r) => r.archetype);
}
