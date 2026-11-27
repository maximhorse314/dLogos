// The polls' one-statement reads return the bytes the reads before them returned (`_oracle/polls.ts`,
// frozen on 2026-10-21): the board, a poll by slug, a subject's polls, a poll page's related polls, its
// live counts and a viewer's votes, the /polls board's live counts by its rule, through demo mode's PGlite driver and through the live client
// (node-postgres over the wire, `_wire.ts`), so both drivers' value parsing is pinned.
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { countPollBoardVotes, countPollPageVotes, countPollVotes, getPollPageViewerVotes, getPublicPoll, getViewerVotes, listPublicPolls, listRelatedPolls, type PollSubjectFilter } from "@/services/polls";
import * as old from "./_oracle/polls";
import { serveOverTcp } from "./_wire";

type Row = Record<string, string>;

let demo: Db;
let live: Db;
let stop: () => Promise<void>;
/** Every poll the test seeded (public or not), plus a slug no poll has. */
let slugs: string[] = [];
let subjects: PollSubjectFilter[] = [];
let voters: string[] = [];

const rowsOf = async (db: Db, q: ReturnType<typeof sql>) => ((await db.execute(q)) as unknown as { rows: Row[] }).rows;
const uuid = (group: number, n: number) => `${String(group).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;

before(async () => {
  demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  await seed(demo);
  slugs = [...(await rowsOf(demo, sql`select slug from polls order by slug`)).map((r) => r.slug), "no-such-poll-ffffff"];
  assert.ok(slugs.length > 12, "the polls to compare are seeded");
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

/**
 * Polls on every kind of subject (two shows, a speaker, a nomination, a nomination whose nominee has no
 * name, a topic), every status, ties on votes and on time, options with linked entities in shuffled
 * positions, and real and anonymous votes: more real votes on one poll than its faces need, older votes
 * on others (so the faces' shared limit decides), and a voter with votes on several polls.
 */
async function seed(db: Db) {
  const shows = await rowsOf(db, sql`select id from podcasts p where not exists (select 1 from polls where subject_podcast_id = p.id) order by id limit 2`);
  const people = await rowsOf(db, sql`select id from profiles p where first_name is not null and not exists (select 1 from polls where subject_speaker_id = p.id) order by id limit 24`);
  const nominations = await rowsOf(db, sql`select id, nominee_profile_id from podcast_nomination_metadata m where not exists (select 1 from polls where subject_nomination_id = m.id) order by id limit 1`);
  const [topic] = await rowsOf(db, sql`select id from topics order by id limit 1`);
  assert.ok(shows.length === 2 && people.length === 24 && nominations.length === 1 && topic, "the demo has the rows polls join");
  // A second nomination, of a fixture person on the second show, for the nominee who loses their name.
  nominations.push(...(await rowsOf(db, sql`insert into podcast_nomination_metadata (podcast_id, nominee_profile_id) values (${shows[1].id}, ${people[23].id}) returning id, nominee_profile_id`)));
  // The second nomination's nominee loses their name: its polls resolve to no subject.
  await db.execute(sql`update profiles set first_name = null, last_name = null, username = null where id = ${nominations[1].nominee_profile_id}`);
  // Forty voters: twenty fixture people and twenty more, so the top poll's newest real votes (36) fill the
  // faces' shared limit of a two-poll page (32) and the second poll gets none, in both reads.
  for (let v = 1; v <= 20; v++) {
    await db.execute(sql`insert into profiles (id, slug, first_name, username, email) values (${uuid(94, v)}, ${`seeded-voter-${v}`}, ${v % 2 ? `Voter ${v}` : null}, ${`voter${v}`}, ${`voter${v}@example.test`})`);
  }
  voters = [...people.slice(0, 20).map((p) => p.id), ...Array.from({ length: 20 }, (_, v) => uuid(94, v + 1))];

  type Spec = { subject: string; ref: string; status: string; votes: number; at: string; options?: number };
  const specs: Spec[] = [
    { subject: "subject_podcast_id", ref: shows[0].id, status: "open", votes: 30, at: "2026-10-01 10:00:00+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "decided", votes: 12, at: "2026-09-01 10:00:00.5+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "decided", votes: 12, at: "2026-09-02 10:00:00.123456+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "decided", votes: 12, at: "2026-09-02 10:00:00.123456+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "decided", votes: 2, at: "2026-08-01 10:00:00+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "hidden", votes: 99, at: "2026-10-02 10:00:00+00" },
    { subject: "subject_podcast_id", ref: shows[0].id, status: "draft", votes: 0, at: "2026-10-03 10:00:00+00" },
    { subject: "subject_podcast_id", ref: shows[1].id, status: "decided", votes: 1, at: "2026-07-01 10:00:00+00", options: 0 },
    { subject: "subject_speaker_id", ref: people[20].id, status: "open", votes: 5, at: "2026-10-04 10:00:00+00" },
    { subject: "subject_speaker_id", ref: people[20].id, status: "decided", votes: 3, at: "2026-06-01 10:00:00+00" },
    { subject: "subject_nomination_id", ref: nominations[0].id, status: "open", votes: 4, at: "2026-10-05 10:00:00+00" },
    { subject: "subject_nomination_id", ref: nominations[0].id, status: "decided", votes: 0, at: "2026-05-01 10:00:00+00" },
    { subject: "subject_nomination_id", ref: nominations[1].id, status: "open", votes: 1, at: "2026-10-06 10:00:00+00" },
    { subject: "subject_nomination_id", ref: nominations[1].id, status: "decided", votes: 1, at: "2026-04-01 10:00:00+00" },
    { subject: "subject_topic_id", ref: topic.id, status: "open", votes: 7, at: "2026-10-07 10:00:00+00" },
    { subject: "subject_topic_id", ref: topic.id, status: "decided", votes: 6, at: "2026-03-01 10:00:00+00" },
  ];
  for (const [i, s] of Array.from(specs.entries())) {
    const id = uuid(91, i + 1);
    await db.execute(sql`insert into polls (id, slug, kind, archetype, question, stake, categories, status, source, ${sql.identifier(s.subject)},
        votes_count, opened_at, decided_at, outcome, created_at)
      values (${id}, ${`seeded-poll-${String(i + 1).padStart(2, "0")}-abcdef`}, 'guest', 'who_next', ${`Question ${i + 1}?`}, 'The stake',
        ${i % 3 === 0 ? sql`array['ai', '', 'energy']` : sql`array['']`}, ${s.status}, 'admin', ${s.ref}, ${s.votes},
        ${i % 4 === 0 ? null : s.at}, ${s.status === "decided" ? s.at : null}, ${s.status === "decided" ? "It was decided" : null}, ${s.at})`);
    const options = s.options ?? 3;
    for (let k = options; k >= 1; k--) {
      const linked = k === 2 ? sql`, option_profile_id` : k === 3 ? sql`, option_podcast_id` : sql``;
      const ref = k === 2 ? sql`, ${people[21].id}` : k === 3 ? sql`, ${shows[1].id}` : sql``;
      await db.execute(sql`insert into poll_options (id, poll_id, position, label, votes_count, is_winner${linked})
        values (${uuid(92, i * 10 + k)}, ${id}, ${k}, ${`Option ${k}`}, ${Math.max(0, s.votes - k)}, ${s.status === "decided" && k === 1}${ref})`);
    }
  }
  // Votes: the top poll gets 20 real voters (more than its faces need) plus anonymous ones; the others a few older ones.
  const vote = (poll: number, option: number, voter: string | null, at: string) =>
    db.execute(sql`insert into poll_votes (poll_id, option_id, profile_id, anon_id, created_at)
      values (${uuid(91, poll)}, ${uuid(92, (poll - 1) * 10 + option)}, ${voter}, ${voter ? null : `anon-${poll}-${at}`}, ${at})`);
  for (let v = 0; v < 36; v++) await vote(1, 1 + (v % 3), voters[v], `2026-10-10 10:00:${String(v).padStart(2, "0")}+00`);
  for (let a = 0; a < 3; a++) await vote(1, 1, null, `2026-10-11 10:00:0${a}+00`);
  for (const poll of [2, 3, 4, 5, 9, 10, 11, 13, 15]) {
    for (let v = 0; v < 5; v++) await vote(poll, 1 + (v % 3), voters[(poll + v) % 20], `2026-0${1 + (poll % 9)}-0${1 + v} 09:00:00.${poll}${v}+00`);
  }
  subjects = [
    { type: "podcast", id: shows[0].id },
    { type: "podcast", id: shows[1].id },
    { type: "speaker", id: people[20].id },
    { type: "nomination", id: nominations[0].id },
    { type: "nomination", id: nominations[1].id },
  ];
}

/** A poll's nomination id, read from the row (its subject does not resolve when the nominee has no name). */
const subjectOf = async (db: Db, slug: string) => (await rowsOf(db, sql`select subject_nomination_id from polls where slug = ${slug}`))[0].subject_nomination_id;

const drivers = () => [
  ["pglite", demo],
  ["wire", live],
] as const;

/** The same bytes, or the first difference. */
function same(label: string, actual: unknown, expected: unknown) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), label);
}

/** A map's entries by key: neither read ever ordered its rows, and every caller reads the map by key. */
const byKey = <V>(map: Map<string, V>) => Array.from(map).sort(([a], [b]) => a.localeCompare(b));
/** Counts by key, each poll's options by key too: the old read listed them in the table's order (no
 *  `order by`), the new one by position; the cards look each option up by id. */
const countsByKey = (map: Map<string, { votes: number; options: Record<string, number> }>) =>
  byKey(map).map(([id, c]) => [id, { votes: c.votes, options: Object.fromEntries(Object.entries(c.options).sort(([x], [y]) => x.localeCompare(y))) }]);

test("the board and a subject's polls: the one statement returns the old list at every limit, subject and exclusion", async () => {
  for (const [driver, db] of drivers()) {
    for (const limit of [48, 5, 2, 1]) same(`${driver}: board, limit ${limit}`, await listPublicPolls(db, { limit }), await old.listPublicPolls(db, { limit }));
    for (const subject of subjects) {
      for (const excludeId of [undefined, uuid(91, 1), uuid(91, 9)]) {
        const input = { subject, excludeId, limit: 3 };
        same(`${driver}: ${subject.type} ${subject.id} without ${excludeId}`, await listPublicPolls(db, input), await old.listPublicPolls(db, input));
      }
    }
  }
  const two = await listPublicPolls(demo, { limit: 2 });
  assert.deepEqual(two.map((p) => p.voters?.length), [4, 0], "a two-poll page: the top poll's newest votes fill the shared limit");
  const board = await listPublicPolls(demo, { limit: 48 });
  assert.ok(board.some((p) => (p.voters?.length ?? 0) === 4) && board.some((p) => p.voters?.length === 0), "the board carries full and empty face stacks");
  assert.ok(board.some((p) => p.options.some((o) => o.entity?.type === "speaker")) && board.some((p) => p.options.some((o) => o.entity?.type === "podcast")), "options link both kinds");
});

test("a poll by slug, and a poll page's related polls by its slug: the old bytes for every poll (public, hidden, draft, unknown)", async () => {
  let related = 0;
  for (const [driver, db] of drivers()) {
    for (const slug of slugs) {
      same(`${driver}: poll ${slug}`, await getPublicPoll(db, slug), await old.getPublicPoll(db, slug));
      const mine = await listRelatedPolls(db, slug);
      same(`${driver}: related to ${slug}`, mine, await old.relatedOf(db, slug));
      related += mine.length;
    }
  }
  assert.ok(related > 0, "some poll has related polls");
});

/**
 * The one difference, accepted: a poll whose subject resolves to no one (a nominee without a name) shows
 * no related polls, as before, but its page's ids by slug still take the related polls' (the statement
 * does not repeat `resolvePoll`'s display-name rule), so its live hole and viewer hole carry numbers for
 * polls the page does not render. Nothing reads them. Only these seeded polls are such.
 */
const UNNAMED_SUBJECT = new Set(["seeded-poll-13-abcdef", "seeded-poll-14-abcdef"]);

test("a poll page's live counts and a viewer's votes by its slug: the old numbers over the gate's and related polls' ids", async () => {
  for (const [driver, db] of drivers()) {
    for (const slug of slugs) {
      const gate = await old.getPublicPoll(db, slug);
      // The ids the old page read numbers for; for an unnamed subject, plus the related polls it does not show.
      const ids = UNNAMED_SUBJECT.has(slug) && gate
        ? [gate.id, ...(await old.listPublicPolls(db, { subject: { type: "nomination", id: gate.subject?.id ?? (await subjectOf(db, slug)) }, excludeId: gate.id, limit: 3 })).map((p) => p.id)]
        : await old.pageIdsOf(db, slug);
      if (UNNAMED_SUBJECT.has(slug)) assert.deepEqual(await old.pageIdsOf(db, slug), gate ? [gate.id] : [], `${slug}: the old page read only the poll's own numbers`);
      same(`${driver}: counts on ${slug}`, countsByKey(await countPollPageVotes(db, slug)), countsByKey(await old.countPollVotes(db, ids)));
      same(`${driver}: counts of ${ids.length} ids`, countsByKey(await countPollVotes(db, ids)), countsByKey(await old.countPollVotes(db, ids)));
      for (const profileId of [voters[0], voters[7], uuid(93, 1)]) {
        const voter = { profileId, anonId: null };
        same(`${driver}: ${profileId}'s votes on ${slug}`, byKey(await getPollPageViewerVotes(db, slug, profileId)), byKey(await old.getViewerVotes(db, ids, voter)));
        same(`${driver}: ${profileId}'s votes on ${ids.length} ids`, byKey(await getViewerVotes(db, ids, voter)), byKey(await old.getViewerVotes(db, ids, voter)));
      }
    }
  }
  const top = await countPollPageVotes(demo, "seeded-poll-01-abcdef");
  assert.equal(top.size, 4, "the top poll and its three related polls");
  assert.deepEqual(top.get(uuid(91, 1))?.options, { [uuid(92, 1)]: 29, [uuid(92, 2)]: 28, [uuid(92, 3)]: 27 }, "each option's count, by position");
});

test("/polls' live counts by the board's rule: the old counts over the old board's ids", async () => {
  for (const [driver, db] of drivers()) {
    // The board's own size, and cuts inside the seeded polls (ties on votes and on time decide who is in).
    for (const limit of [48, 7, 1]) {
      const ids = (await old.listPublicPolls(db, { limit })).map((p) => p.id);
      same(`${driver}: board counts, top ${limit}`, countsByKey(await countPollBoardVotes(db, limit)), countsByKey(await old.countPollVotes(db, ids)));
    }
  }
  assert.ok((await countPollBoardVotes(demo, 48)).size > 7, "the board holds more polls than the narrow cut");
});
