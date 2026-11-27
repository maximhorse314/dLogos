import { and, countDistinct, eq, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { nominationSignatures as ns, podcastNominationMetadata as meta, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonRows, runBundle, type IdRef } from "@/db/bundle";
import { renderableImage } from "@/lib/images/renderable";
import { rankNominationsOrder, rankNominationsQuery, toRankedNomination, type RankNominationsQuery } from "@/services/discovery/rankings";
import { NEWEST_ORDER, newestSignaturesQuery, toListedSignature } from "@/services/votes/reads";
import { latestAppearancePerPair } from "@/services/podcastIndex";
import { notHidden } from "./hidden";
import type { NominationAppearance, NominationList, NominationListQuery, NominationListRow, NominationListSignature } from "./types";

/**
 * THE NOMINATION LISTS: a show's nominations (`listPodcastNominations`) and a person's across every
 * show (`listSpeakerNominations`), thin variants over one core (`nominationListColumns`, itself over the
 * one ranking core `discovery.rankNominationsQuery`) that fix the subject. A row is one nomination with
 * its counts, its page's status and tags, the nominee and the show, and (opt-in) its newest public
 * signatures. A hidden nomination is in no row and no total. Money is not here: the pledge engine's
 * totals are the caller's (`services/pledges/totals` `loadNominationMoneyTotals`).
 *
 * ONE statement: the ranked page as a subquery, each row joined to the nominee's profile fields, the
 * page's metadata and its latest public appearance on the show (`latestAppearancePerPair`, one scan of
 * the subject's speaker rows), its faces as a correlated column, and the total beside it. The subject is
 * an `IdRef`, so a page bundle keyed by its slug adds these columns to its own statement.
 */

const MAX_SIGNATURES = 12;
const SORT = { votes: "votes", recent: "hot", newest: "newest", latest: "latest" } as const;
const RANKED = "list_ranked";

/** Whose nominations: a show's, a person's, or one pair's. Ids, or expressions the statement resolves. */
export interface NominationListSubject {
  podcastId?: IdRef;
  nomineeProfileId?: IdRef;
}

const rankQueryOf = (subject: NominationListSubject, query: NominationListQuery): RankNominationsQuery => ({
  podcastId: subject.podcastId,
  nomineeProfileId: subject.nomineeProfileId,
  sort: SORT[query.sort ?? "votes"],
  recentDays: query.recentDays ?? null,
  limit: Math.trunc(query.limit ?? 100),
});

/** The ranked subquery's own column (Drizzle would write an aliased field bare, and `categories` is on two tables here). */
const ranked = (key: string) => sql.raw(`"${RANKED}"."${key}"`);
const RANK_KEYS = ["votes", "recentVotes", "firstVoteAt", "lastVoteAt", "categories", "podcastId", "podcastSlug", "podcastName", "podcastImage", "personId", "personSlug", "personHandle", "personFirst", "personLast", "personImage"];

/**
 * THE LIST ROWS (builder): the ranked page (`rankNominationsQuery`), each row with the nominee's profile
 * fields, the page's status and tags and, with `include.signatures`, its newest public signatures. Map
 * with `toNominationListRow`. `extra`: more per-row columns over the row's pair (a board's faces).
 */
export function nominationListQuery(
  db: Db,
  subject: NominationListSubject,
  query: NominationListQuery,
  extra?: (pair: { podcastId: SQL; nomineeProfileId: SQL }) => Record<string, SQL.Aliased>,
) {
  const rankQuery = rankQueryOf(subject, query);
  const page = rankNominationsQuery(db, rankQuery).as(RANKED);
  const person = alias(profiles, "list_person");
  const pair = { podcastId: ranked("podcastId"), nomineeProfileId: ranked("personId") };
  const perRow = Math.min(Math.max(0, Math.trunc(query.include?.signatures ?? 0)), MAX_SIGNATURES);
  const seen = latestAppearancePerPair(db, { podcastId: subject.podcastId, profileId: subject.nomineeProfileId });
  return db
    .select({
      ...Object.fromEntries(RANK_KEYS.map((key) => [key, sql`${ranked(key)}`.as(key)])),
      ...jsonFields({
        personBio: person.bio,
        personFollowers: person.xFollowerCount,
        personCategories: person.categories,
        status: meta.nominationStatus,
        statusUrl: meta.statusUrl,
        statusNote: meta.statusNote,
        tags: meta.tags,
      }),
      appearance: sql`case when ${seen.episodeSlug} is null then null else json_build_object('podcastSlug', ${seen.podcastSlug}, 'episodeSlug', ${seen.episodeSlug}, 'title', ${seen.title}, 'publishedAt', ${seen.publishedAt}) end`.as("appearance"),
      ...(perRow ? { signatures: jsonRows(newestSignaturesQuery(db, { pair, perPair: perRow, filter: { publicOnly: true } }), NEWEST_ORDER).as("signatures") } : {}),
      ...(extra ? extra(pair) : {}),
    })
    .from(page)
    .leftJoin(person, eq(person.id, pair.nomineeProfileId))
    .leftJoin(meta, and(eq(meta.podcastId, pair.podcastId), eq(meta.nomineeProfileId, pair.nomineeProfileId)))
    .leftJoin(seen, and(eq(seen.podcastId, pair.podcastId), eq(seen.profileId, pair.nomineeProfileId)))
    .orderBy(rankNominationsOrder(rankQuery, ranked));
}

/** The subject's total: the show's nominees, or the person's shows (hidden ones left out). */
export function nominationListTotal(subject: NominationListSubject): SQL<number> {
  const by = subject.podcastId ? ns.nomineeProfileId : ns.podcastId;
  return sql<number>`(select ${countDistinct(by)} from ${ns} where ${and(
    subject.podcastId ? eq(ns.podcastId, subject.podcastId) : undefined,
    subject.nomineeProfileId ? eq(ns.nomineeProfileId, subject.nomineeProfileId) : undefined,
    notHidden(ns.podcastId, ns.nomineeProfileId),
  )})`;
}

/** The list as bundle columns: `list_rows` (in the ranking's order) and `list_total`. Map with `toNominationList`. */
export function nominationListColumns(db: Db, subject: NominationListSubject, query: NominationListQuery, extra?: Parameters<typeof nominationListQuery>[3]) {
  return {
    list_rows: jsonRows(nominationListQuery(db, subject, query, extra), rankNominationsOrder(rankQueryOf(subject, query))),
    list_total: nominationListTotal(subject),
  };
}

export type RawNominationListRow = Parameters<typeof toRankedNomination>[0] &
  Record<"personBio" | "personFollowers" | "personCategories" | "status" | "statusUrl" | "statusNote" | "tags", unknown> & { appearance?: unknown; signatures?: unknown };

function iso(value: unknown): string | null {
  if (value == null || value === "") return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** A public face as a list row carries it. */
function toListSignature(raw: Parameters<typeof toListedSignature>[0]): NominationListSignature {
  const r = toListedSignature(raw);
  return {
    id: r.id,
    name: r.displayName,
    comment: r.comment,
    createdAt: iso(r.createdAt),
    signer: r.signer ? { id: r.signer.id, slug: r.signer.slug, imageUrl: renderableImage(r.signer.imageUrl, "person") } : null,
  };
}

function toAppearance(raw: unknown): NominationAppearance | null {
  const a = raw as Partial<NominationAppearance> | null | undefined;
  if (!a?.episodeSlug || !a.podcastSlug) return null;
  return { podcastSlug: a.podcastSlug, episodeSlug: a.episodeSlug, title: a.title ?? "", publishedAt: iso(a.publishedAt) };
}

/** One list row (awaited, or inside `list_rows`). */
export function toNominationListRow(raw: RawNominationListRow): NominationListRow {
  const r = toRankedNomination(raw);
  const words = (value: unknown) => ((value as string[] | null) ?? []).filter(Boolean);
  return {
    podcast: { id: r.podcast.id, slug: r.podcast.slug, name: r.podcast.name, imageUrl: r.podcast.imageUrl },
    nominee: {
      ...r.nominee,
      firstName: (raw.personFirst as string | null) ?? null,
      lastName: (raw.personLast as string | null) ?? null,
      bio: (raw.personBio as string | null) ?? null,
      followers: (raw.personFollowers as number | null) ?? null,
      categories: words(raw.personCategories),
    },
    votes: r.votes,
    recentVotes: r.recentVotes,
    firstVoteAt: r.firstVoteAt,
    lastVoteAt: r.lastVoteAt,
    status: { status: (raw.status as string | null) || "accepted", url: (raw.statusUrl as string | null) || null, note: (raw.statusNote as string | null) || null },
    appearance: toAppearance(raw.appearance),
    tags: words(raw.tags),
    ...(raw.signatures !== undefined ? { signatures: ((raw.signatures as Parameters<typeof toListedSignature>[0][] | null) ?? []).map(toListSignature) } : {}),
  };
}

/** `nominationListColumns`' answer as the list. */
export function toNominationList(raw: { list_rows: unknown; list_total: unknown }): NominationList {
  return { rows: ((raw.list_rows as RawNominationListRow[] | null) ?? []).map(toNominationListRow), total: Number(raw.list_total ?? 0) };
}

/** The core: one subject's list (`nominationListColumns`), one statement. */
async function listNominations(db: Db, subject: NominationListSubject, query: NominationListQuery): Promise<NominationList> {
  return toNominationList(await runBundle(db, nominationListColumns(db, subject, query)));
}

/** One show's nominations (its board), most signatures first by default; `total` is the show's nominees. */
export const listPodcastNominations = (db: Db, input: { podcastId: string; nomineeProfileId?: string } & NominationListQuery): Promise<NominationList> =>
  listNominations(db, { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId }, input);

/** One person's nominations across every show, most signatures first by default; `total` is their shows. */
export const listSpeakerNominations = (db: Db, input: { nomineeProfileId: string } & NominationListQuery): Promise<NominationList> =>
  listNominations(db, { nomineeProfileId: input.nomineeProfileId }, input);
