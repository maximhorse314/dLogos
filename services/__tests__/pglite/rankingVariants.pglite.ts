// The ranking core's newer knobs and its variants against real SQL (PGlite, demo fixtures).
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcasts as podcastsTable, profiles as profilesTable } from "@/db/schema";
import {
  listHottestNominations,
  listKols,
  listNominationsForPodcast,
  listNominationsForSpeaker,
  listPodcastsByVotes,
  listRecommendedNominations,
  listSpeakersByVotes,
  listSpeakersForShows,
  listTeaserNominations,
  rankNominations,
  rankPodcastNominees,
} from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { IDS } from "@/mocks/demo/fixtures/ids";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profiles = FIXTURES.profiles as Row[];
const podcasts = FIXTURES.podcasts as Row[];
const hiddenPairs = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => `${m.podcast_id}:${m.nominee_profile_id}`),
);
const pairKey = (s: { podcast_id?: unknown; nominee_profile_id?: unknown }) => `${s.podcast_id}:${s.nominee_profile_id}`;
const visible = signatures.filter((s) => !hiddenPairs.has(pairKey(s)));
const pairs = new Map<string, number>();
for (const s of visible) pairs.set(pairKey(s), (pairs.get(pairKey(s)) ?? 0) + 1);

// A burst of recent signatures on the smallest visible pair, so the hot sort has something to lift.
const [risingKey] = Array.from(pairs.entries()).sort((a, b) => a[1] - b[1])[0];
const [risingPodcast, risingNominee] = risingKey.split(":");
let seeded = false;
async function db() {
  const handle = await getDemoDb();
  if (!seeded) {
    seeded = true;
    for (const i of [1, 2, 3, 4, 5, 6]) {
      await handle.insert(nominationSignatures).values({
        podcastId: risingPodcast,
        nomineeProfileId: risingNominee,
        firstName: "Rising",
        lastName: `Fan${i}`,
        email: `rising-${i}@example.com`,
        inviteCode: `RISE${i}`,
        createdAt: sql`now() - interval '1 day'` as unknown as string,
      });
    }
    pairs.set(risingKey, (pairs.get(risingKey) ?? 0) + 6);
  }
  return handle;
}

test("hot: the most recent signatures first, the rising pair among them", async () => {
  const rows = await listHottestNominations(await db(), { recentDays: 7, limit: 100 });
  const rising = rows.find((r) => `${r.podcast.id}:${r.nominee.id}` === risingKey);
  assert.ok(rising && rising.recentVotes >= 6);
  assert.ok(rows.every((r, i) => i === 0 || rows[i - 1].recentVotes >= r.recentVotes));
});

test("maxPerPodcast caps a show's nominations before the limit; exclude leaves pairs out", async () => {
  const handle = await db();
  const capped = await rankNominations(handle, { maxPerPodcast: 1, limit: 100 });
  const shows = capped.map((r) => r.podcast.id);
  assert.equal(new Set(shows).size, shows.length, "one per show");
  const top = (await rankNominations(handle, { limit: 3 }))[0];
  const without = await rankNominations(handle, { limit: 100, exclude: [{ podcastId: top.podcast.id, nomineeProfileId: top.nominee.id }] });
  assert.ok(!without.some((r) => r.podcast.id === top.podcast.id && r.nominee.id === top.nominee.id));
  assert.equal(without.length, pairs.size - 1);
});

test("latest: the newest signature first", async () => {
  const rows = await rankNominations(await db(), { sort: "latest", limit: 50 });
  const times = rows.map((r) => Date.parse(r.lastVoteAt ?? ""));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] >= t));
});

test("a show's and a person's nominations; a show's leaderboard with its nominee total", async () => {
  const handle = await db();
  const show = await listNominationsForPodcast(handle, { podcastId: IDS.podcastJre, limit: 50 });
  const expected = Array.from(pairs.keys()).filter((k) => k.startsWith(`${IDS.podcastJre}:`));
  assert.deepEqual(show.map((r) => `${r.podcast.id}:${r.nominee.id}`).sort(), expected.sort());
  const person = await listNominationsForSpeaker(handle, { nomineeProfileId: IDS.profCarmack, limit: 50 });
  assert.ok(person.every((r) => r.nominee.id === IDS.profCarmack));
  const board = await rankPodcastNominees(handle, { podcastId: IDS.podcastJre, limit: 2 });
  assert.equal(board.total, expected.length);
  assert.equal(board.rows.length, Math.min(2, expected.length));
  assert.ok(board.rows.every((r) => r.x_handle === null || r.x_handle.startsWith("@")));
  assert.deepEqual(await rankPodcastNominees(handle, { podcastId: IDS.podcastJre, limit: 0 }), { rows: [], total: expected.length });
});

test("every nominated show and person by votes; the KOL rail is KOLs only", async () => {
  const handle = await db();
  const shows = await listPodcastsByVotes(handle, { limit: 500 });
  assert.equal(shows.length, new Set(Array.from(pairs.keys()).map((k) => k.split(":")[0])).size);
  const people = await listSpeakersByVotes(handle, { limit: 500 });
  assert.equal(people.length, new Set(Array.from(pairs.keys()).map((k) => k.split(":")[1])).size);
  const kols = await listKols(handle, { sort: "popularity", limit: 50 });
  const kolIds = new Set(profiles.filter((p) => p.node_type === "kol").map((p) => String(p.id)));
  assert.ok(kols.every((k) => kolIds.has(k.id)));
  assert.ok(kols.every((k, i) => i === 0 || kols[i - 1].followers >= k.followers));
});

test("the picker's pages: each reads only its own rows, picking up where the last one stopped", async () => {
  const handle = await db();
  const shows = await listPodcastsByVotes(handle, { limit: 500 });
  const [showsA, showsB] = [await listPodcastsByVotes(handle, { limit: 2 }), await listPodcastsByVotes(handle, { limit: 2, offset: 2 })];
  assert.deepEqual([...showsA, ...showsB].map((r) => r.id), shows.slice(0, 4).map((r) => r.id));
  assert.deepEqual(await listPodcastsByVotes(handle, { limit: 5, offset: shows.length }), []);
  const people = await listSpeakersByVotes(handle, { limit: 500 });
  const [peopleA, peopleB] = [await listSpeakersByVotes(handle, { limit: 3 }), await listSpeakersByVotes(handle, { limit: 3, offset: 3 })];
  assert.deepEqual([...peopleA, ...peopleB].map((r) => r.id), people.slice(0, 6).map((r) => r.id));
  assert.deepEqual(await listSpeakersByVotes(handle, { limit: 5, offset: people.length }), []);
});

test("the speakers on picked shows: ordered by their votes there, each counting their votes on every show", async () => {
  const handle = await db();
  const rows = await listSpeakersForShows(handle, { podcastIds: [IDS.podcastJre], limit: 10 });
  assert.ok(rows.length > 0);
  const everywhere = (id: string) => Array.from(pairs.entries()).reduce((sum, [key, n]) => (key.endsWith(`:${id}`) ? sum + n : sum), 0);
  for (const row of rows) {
    assert.equal(row.totalVotes, everywhere(row.person.id));
    assert.ok(row.totalVotes >= row.votes);
  }
  assert.deepEqual(await listSpeakersForShows(handle, { podcastIds: [], limit: 10 }), []);
});

test("recommendations put the pairing of a picked show and a picked person first", async () => {
  const handle = await db();
  const carmack = profiles.find((p) => p.id === IDS.profCarmack)!;
  const onJre = pairs.has(`${IDS.podcastJre}:${IDS.profCarmack}`);
  const rows = await listRecommendedNominations(handle, { podcastIds: [IDS.podcastJre], xHandles: [String(carmack.x_handle)], limit: 5 });
  assert.ok(rows.length > 0 && rows.length <= 5);
  if (onJre) assert.equal(`${rows[0].podcast.id}:${rows[0].nominee.id}`, `${IDS.podcastJre}:${IDS.profCarmack}`);
  assert.deepEqual(await listRecommendedNominations(handle, { podcastIds: [], xHandles: [], limit: 5 }), []);
});

test("the teaser picks a named person's real nomination, the chosen show first", async () => {
  const handle = await db();
  const carmack = profiles.find((p) => p.id === IDS.profCarmack)!;
  const name = [carmack.first_name, carmack.last_name].filter(Boolean).join(" ");
  const theirs = Array.from(pairs.keys()).filter((k) => k.endsWith(`:${IDS.profCarmack}`));
  const show = podcasts.find((p) => p.id === theirs[0].split(":")[0])!;
  const [pick] = await listTeaserNominations(handle, [{ name, show: String(show.name), face: "/faces/x.jpg" }]);
  assert.equal(pick.speaker.profileId, IDS.profCarmack);
  assert.equal(pick.show.id, show.id);
  assert.equal(pick.votes, pairs.get(theirs[0]));
  assert.deepEqual(await listTeaserNominations(handle, [{ name: "Nobody Atall", show: "None", face: "" }]), []);
  // Every person resolves from the one name statement: a miss beside a hit leaves the hit.
  const both = await listTeaserNominations(handle, [{ name: "Nobody Atall", show: "None", face: "" }, { name, show: String(show.name), face: "/faces/x.jpg" }]);
  assert.deepEqual(both.map((n) => n.speaker.profileId), [IDS.profCarmack]);
});

test("rankNominations by an IdRef: a show and a person named by a slug lookup rank the same rows as by their ids", async () => {
  const db = await getDemoDb();
  for (const show of podcasts.filter((p) => p.slug)) {
    const id = String(show.id);
    const bySlug = sql`(select ${podcastsTable.id} from ${podcastsTable} where ${podcastsTable.slug} = ${String(show.slug)})`;
    for (const query of [{ limit: 50 }, { sort: "newest" as const, limit: 10 }, { windowDays: 7, limit: 20 }]) {
      assert.deepEqual(await rankNominations(db, { ...query, podcastId: bySlug }), await rankNominations(db, { ...query, podcastId: id }), `${show.slug} ${JSON.stringify(query)}`);
    }
  }
  const person = profiles.find((p) => p.slug && visible.some((s) => s.nominee_profile_id === p.id))!;
  const personRef = sql`(select ${profilesTable.id} from ${profilesTable} where ${profilesTable.slug} = ${String(person.slug)})`;
  assert.deepEqual(await rankNominations(db, { nomineeProfileId: personRef, limit: 50 }), await rankNominations(db, { nomineeProfileId: String(person.id), limit: 50 }));
});

test("rankNominations over a pairs subquery: only those nominations, in the ranking's order", async () => {
  const db = await getDemoDb();
  const all = await rankNominations(db, { limit: 500 });
  const some = all.filter((_, i) => i % 3 === 0);
  const pairs = sql`select * from (values ${sql.join(
    some.map((r) => sql`(${r.podcast.id}::uuid, ${r.nominee.id}::uuid)`),
    sql`, `,
  )}) as picked(podcast_id, nominee_profile_id)`;
  assert.ok(some.length > 1, "the demo ranks several nominations");
  assert.deepEqual(await rankNominations(db, { pairs, limit: 500 }), some);
});
