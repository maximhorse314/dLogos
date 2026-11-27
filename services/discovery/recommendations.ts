import { sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { toHandle } from "@/services/profiles/identity";
import { countSpeakers } from "./live";
import { listNominationsForPodcast, rankedJson, toRankedNomination } from "./rankings";
import { clamp, unique } from "./rows";
import type { PersonRef, PodcastRef, RankedNomination } from "./types";

// A "pairing" (a nomination whose show AND person are both among the fan's picks) is the aha
// intersection and dominates; a nomination surfaced by a picked person outranks one surfaced only
// by a picked show, and one surfaced by both is reinforced. Signature count breaks ties.
const PAIRING_BOOST = 100_000;
const SPEAKER_SOURCE_BOOST = 1_000;
const PODCAST_SOURCE_BOOST = 500;

/** How many nominations each pick contributes before the ranking (each pick's list, most signatures first). */
export const perSourceLimit = (limit: number) => Math.max(limit, 6);

/** Picks a statement reads: ids in hand (their order is their rank) or a subquery of `(id, ord)` rows. */
export type PickSet = readonly string[] | SQL;

const pickRows = (picks: PickSet): SQL =>
  Array.isArray(picks)
    ? picks.length
      ? sql`select t.id, t.ord from unnest(array[${sql.join(
          picks.map((id) => sql`${id}::uuid`),
          sql`, `,
        )}]) with ordinality t(id, ord)`
      : sql`select null::uuid, null::bigint where false`
    : (picks as SQL);

/**
 * THE RECOMMENDATION RULE (a builder, one statement): each pick's nominations (a picked show's, a picked
 * person's: `perSourceLimit(limit)` each, most signatures first, by the ranking core's own builder), scored
 * once per nomination: its signatures, plus `PAIRING_BOOST` when its show AND its person are both picked,
 * plus `SPEAKER_SOURCE_BOOST` when a picked person surfaced it and `PODCAST_SOURCE_BOOST` when a picked
 * show did; then most signatures, then the latest vote (to the millisecond), then the order the picks
 * surfaced it (people first, each pick's own order). The first `limit`, one `rowColumns`-shaped row each
 * (`row`: the ranking's row, `n`: its place). Read it awaited or with `jsonRows` ordered by `s.n`; map each
 * `row` with `toRankedNomination`. Used by `listRecommendedNominations` and the dashboard's suggestions.
 */
export function recommendedNominationsQuery(db: Db, { shows, people, limit }: { shows: PickSet; people: PickSet; limit: number }) {
  const perSource = perSourceLimit(limit);
  const byShow = rankedJson.nominations(db, { podcastId: sql`rec_s.id`, sort: "votes", limit: perSource });
  const byPerson = rankedJson.nominations(db, { nomineeProfileId: sql`rec_p.id`, sort: "votes", limit: perSource });
  const candidates = sql`select 0 as grp, rec_p.ord as src, e.i as pos, e.v from (${pickRows(people)}) rec_p(id, ord) cross join lateral json_array_elements(${byPerson}) with ordinality e(v, i)
    union all
    select 1, rec_s.ord, e.i, e.v from (${pickRows(shows)}) rec_s(id, ord) cross join lateral json_array_elements(${byShow}) with ordinality e(v, i)`;
  const paired = sql`((c.v->>'podcastId')::uuid in (select ps.id from (${pickRows(shows)}) ps(id, ord)) and (c.v->>'personId')::uuid in (select pp.id from (${pickRows(people)}) pp(id, ord)))`;
  const scored = sql`select
      (array_agg(c.v order by c.grp, c.src, c.pos))[1] as row,
      max((c.v->>'votes')::int) as votes,
      max(date_trunc('milliseconds', (c.v->>'lastVoteAt')::timestamptz)) as last,
      max((c.v->>'votes')::int)
        + (case when bool_or(${paired}) then ${sql.raw(String(PAIRING_BOOST))} else 0 end)
        + (case when bool_or(c.grp = 0) then ${sql.raw(String(SPEAKER_SOURCE_BOOST))} else 0 end)
        + (case when bool_or(c.grp = 1) then ${sql.raw(String(PODCAST_SOURCE_BOOST))} else 0 end) as score,
      min(array[c.grp::bigint, c.src::bigint, c.pos::bigint]) as first_at
    from (${candidates}) c
    group by c.v->>'podcastId', c.v->>'personId'`;
  return db
    .select({ row: sql<unknown>`r.row`.as("row"), n: sql<number>`r.n`.as("n") })
    .from(sql`(select k.row, row_number() over (order by k.score desc, k.votes desc, k.last desc nulls last, k.first_at) as n from (${scored}) k) r`)
    .orderBy(sql`r.n`)
    .limit(clamp(limit));
}

/** `recommendedNominationsQuery`'s rows (awaited, or a bundle's JSON) as nominations, in order. */
export const toRecommendedNominations = (rows: readonly unknown[] | null | undefined): RankedNomination[] =>
  (rows ?? []).map((r) => toRankedNomination((r as { row: Parameters<typeof toRankedNomination>[0] }).row));

/**
 * Nominations personalized to a fan's picks (followed or onboarding-picked shows and people), ranked by
 * the recommendation rule (`recommendedNominationsQuery`), one statement: the people are looked up by
 * handle inside it. Callers top up with trending when this falls short.
 */
export async function listRecommendedNominations(
  db: Db,
  { podcastIds, xHandles, limit = 8 }: { podcastIds: readonly string[]; xHandles: readonly string[]; limit?: number },
): Promise<RankedNomination[]> {
  const shows = unique(podcastIds);
  const handles = unique(xHandles.map(toHandle).filter((h): h is string => !!h));
  if (shows.length === 0 && handles.length === 0) return [];
  const people = handles.length
    ? sql`select ${profiles.id}, h.ord from unnest(array[${sql.join(
        handles.map((h) => sql`${h}::text`),
        sql`, `,
      )}]) with ordinality h(handle, ord) join ${profiles} on ${profiles.xHandle} = h.handle`
    : [];
  return toRecommendedNominations(await recommendedNominationsQuery(db, { shows, people, limit }));
}

/** One person nominated on a fan's picked shows (onboarding's speaker step). */
export interface ShowSpeaker {
  person: PersonRef;
  /** Signatures for them across the picked shows. */
  votes: number;
  /** The picked show whose fans asked for them most. */
  wantedOn: PodcastRef;
}

/** A show speaker as listed: with every signature for them on any show, the count their card shows. */
export type ListedShowSpeaker = ShowSpeaker & { totalVotes: number };

/**
 * The people nominated on a fan's picked shows, most signatures first: each show's nominations
 * merged by person (a person nominated on two picked shows counts both), named by the show that
 * wants them most. Ties fall to the name so the order is stable.
 */
export function rankShowSpeakers(perShow: readonly (readonly RankedNomination[])[], limit: number): ShowSpeaker[] {
  const byPerson = new Map<string, { person: PersonRef; votes: number; best: RankedNomination }>();
  for (const nomination of perShow.flat()) {
    const seen = byPerson.get(nomination.nominee.id);
    if (!seen) {
      byPerson.set(nomination.nominee.id, { person: nomination.nominee, votes: nomination.votes, best: nomination });
      continue;
    }
    seen.votes += nomination.votes;
    if (nomination.votes > seen.best.votes) seen.best = nomination;
  }
  return Array.from(byPerson.values())
    .sort((a, b) => b.votes - a.votes || a.person.name.localeCompare(b.person.name))
    .slice(0, limit)
    .map(({ person, votes, best }) => ({ person, votes, wantedOn: best.podcast }));
}

/**
 * `rankShowSpeakers` over the picked shows' nominations (`listNominationsForPodcast`, hidden ones left out in SQL),
 * each with their votes on every show (`countSpeakers`): the order comes from the picked shows, the count a card
 * shows is the person's, so it means the same thing on every card of the grid.
 */
export async function listSpeakersForShows(
  db: Db,
  { podcastIds, limit = 18 }: { podcastIds: readonly string[]; limit?: number },
): Promise<ListedShowSpeaker[]> {
  const shows = unique(podcastIds);
  if (shows.length === 0) return [];
  const perShow = await Promise.all(shows.map((podcastId) => listNominationsForPodcast(db, { podcastId, limit: 24 })));
  const ranked = rankShowSpeakers(perShow, limit);
  if (ranked.length === 0) return [];
  const totals = await countSpeakers(db, ranked.map((r) => r.person.id));
  return ranked.map((r) => ({ ...r, totalVotes: totals.get(r.person.id)?.votes ?? r.votes }));
}
