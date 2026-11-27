// The nomination page's writes on the live client (`db/client.ts` `connectLive`, node-postgres over
// the wire to PGlite, `_wire.ts`): what each write does, and how many round trips it takes. Every
// query a write sends is one round trip (BEGIN / COMMIT / SAVEPOINT included; node-postgres never
// pipelines). Each case pins the count by outcome (a first vote, a repeat, a star again), so a write
// that regresses to read-then-write fails here. The "was N" notes are the counts before the folds.
// `npm run test:pglite`; each file runs in its own process.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool, PoolClient } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { episodes, nominationCatalysts, nominationSignatures as ns, podcasts, profiles, topics } from "@/db/schema";
import { addVoteAsAdmin, castBackerVote, castPrivateVote, castPublicVote, type Pair, type RecordedVote, type Signer } from "@/services/votes";
import { getRallyCount, recordRally } from "@/services/catalysts";
import { unvoteTopic, voteTopic } from "@/services/topics";
import { addNominationFavorite, ensureNominationFavorite, isNominationFavorite, removeNominationFavorite } from "@/services/favorites";
import { saveEpisode, unsaveEpisode } from "@/services/episodes";
import { recordPageView, resolvePair } from "@/services/nominations";
import { serveOverTcp } from "./_wire";

const id = (n: number) => `00000000-0000-4000-9300-${String(n).padStart(12, "0")}`;
const SHOW = { id: id(1), slug: "trips-test-show", name: "Round Trips Show" };
const GUEST = { id: id(2), slug: "trips-test-guest", firstName: "Guest", lastName: "Trips", profileType: "reserved" };
const FAN = { id: id(3), slug: "trips-test-fan", firstName: "Fia", lastName: "Fan", email: "trips.fan@example.com" };
const OTHER = { id: id(4), slug: "trips-test-other", firstName: "Oto", lastName: "Other", email: "trips.other@example.com" };
const TOPIC = { id: id(5), podcastId: SHOW.id, type: "question", title: "Why?", creatorId: FAN.id };
const CATALYST = { id: id(6), podcastId: SHOW.id, nomineeProfileId: GUEST.id, name: "Cat Alyst" };
const EPISODE = { id: id(7), podcastId: SHOW.id, guid: "trips-guid", slug: "trips-episode", title: "Episode" };

let live: Db;
let stop: () => Promise<void>;
let sent: string[] = [];
const pair: Pair = { podcastId: SHOW.id, nomineeProfileId: GUEST.id };

before(async () => {
  const demo = await getDemoDb();
  await demo.insert(podcasts).values([SHOW]);
  await demo.insert(profiles).values([GUEST, FAN, OTHER]);
  await demo.insert(topics).values([TOPIC]);
  await demo.insert(nominationCatalysts).values([CATALYST]);
  await demo.insert(episodes).values([EPISODE]);
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  stop = served.close;
  live = connectLive(served.url);
  // Every query on every pooled connection, and how many are out at once.
  (live as unknown as { $client: Pool }).$client.on("connect", (client: PoolClient) => {
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    client.query = ((...args: unknown[]) => {
      const first = args[0] as string | { text?: string };
      sent.push((typeof first === "string" ? first : (first?.text ?? "")).replace(/\s+/g, " ").slice(0, 120));
      return query(...args);
    }) as typeof client.query;
  });
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await stop();
});

/** The round trips `run` takes on the live client. */
async function trips(run: (db: Db) => Promise<unknown>): Promise<number> {
  sent = [];
  await run(live);
  return sent.length;
}

/**
 * The statements `run` sends and the most the pool was asked for at once (statements / peak =
 * sequential waves), counted where Drizzle hands a statement to the pool, before any connect.
 */
async function waves(run: (db: Db) => Promise<unknown>): Promise<{ statements: number; peak: number }> {
  const pool = (live as unknown as { $client: Pool }).$client;
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  let inFlight = 0;
  let peak = 0;
  pool.query = ((...args: unknown[]) => {
    peak = Math.max(peak, ++inFlight);
    return query(...args).finally(() => (inFlight -= 1));
  }) as typeof pool.query;
  sent = [];
  try {
    await run(live);
  } finally {
    pool.query = query as typeof pool.query;
  }
  return { statements: sent.length, peak };
}

const codeOf = (run: () => Promise<unknown>) =>
  run().then(
    () => "no error",
    (e: { code?: string; cause?: { code?: string } }) => e?.code ?? e?.cause?.code ?? String(e),
  );
const signer = (email: string, over: Partial<Signer> = {}): Signer => ({ profileId: null, email, firstName: "Some", lastName: "One", displayName: "Some O.", ...over });
const vote = (email: string, over: Partial<Signer> = {}) => ({ pair, signer: signer(email, over), comment: null, ipHash: null, referrerCode: null });
const signature = async (email: string) => (await live.select().from(ns).where(and(eq(ns.podcastId, SHOW.id), eq(ns.nomineeProfileId, GUEST.id), eq(ns.email, email))))[0];

test("a vote: a first vote 4 round trips (the pair's lock), a repeat that links the signer and a plain repeat 1", async () => {
  let first!: RecordedVote;
  assert.equal(
    await trips(async (db) => (first = await castPublicVote(db, { ...vote("trips.first@example.com"), comment: "Hi" }))),
    4,
    "first vote: the repeat check, BEGIN + the pair's lock in one flight, the insert, COMMIT (was 6: BEGIN, the address, the code, the number, the insert, COMMIT)",
  );
  assert.equal(first.isNew, true);
  assert.match(first.inviteCode ?? "", /^[0-9A-F]{6}$/);
  assert.equal(first.signatureNumber, 1);
  assert.equal((await signature("trips.first@example.com")).signerId, null);

  let again!: RecordedVote;
  assert.equal(await trips(async (db) => (again = await castPublicVote(db, vote("trips.first@example.com", { profileId: FAN.id })))), 1, "repeat that links the signer (was 4)");
  assert.deepEqual(again, { ...first, isNew: false });
  assert.equal((await signature("trips.first@example.com")).signerId, FAN.id, "linked to the profile");

  assert.equal(await trips((db) => castPublicVote(db, vote("trips.first@example.com", { profileId: OTHER.id }))), 1, "plain repeat (was 3)");
  const row = await signature("trips.first@example.com");
  assert.deepEqual({ signer: row.signerId, comment: row.comment, number: row.signatureNumber }, { signer: FAN.id, comment: "Hi", number: 1 }, "a linked signature keeps its signer, words and number");

  let second!: RecordedVote;
  assert.equal(await trips(async (db) => (second = await castPrivateVote(db, vote("trips.private@example.com")))), 4, "private first vote (was 6)");
  assert.deepEqual(
    { isNew: second.isNew, number: second.signatureNumber, isPublic: (await signature("trips.private@example.com")).isPublic },
    { isNew: true, number: 2, isPublic: false },
    "repeats never took a number",
  );
  assert.equal(await trips((db) => addVoteAsAdmin(db, { pair, signer: signer("trips.admin@example.com"), isPublic: true, comment: null, actor: { isAdmin: true } })), 4, "admin vote (was 6)");
  assert.equal((await signature("trips.admin@example.com")).source, "admin");
});

test("a vote inside a caller's transaction (a claim): the pair's lock joins it, no savepoint (was SAVEPOINT, 4, RELEASE)", async () => {
  assert.equal(await trips((db) => db.transaction((tx) => castPublicVote(tx as unknown as Db, vote("trips.in-tx@example.com")))), 5, "BEGIN, the repeat check, the lock, the insert, COMMIT");
  assert.equal((await signature("trips.in-tx@example.com")).signatureNumber, 4);
});

test("a pledge's vote: one read, then one write (a new vote under the pair's lock); the backer's own vote takes the listing", async () => {
  const typed = { firstName: "", lastName: "" };
  let fresh!: RecordedVote;
  assert.equal(
    await trips(async (db) => (fresh = await castBackerVote(db, { pair, backerId: OTHER.id, typed, isPublic: true, ipHash: null }))),
    4,
    "new backer vote: the backer read, BEGIN + the lock, the insert, COMMIT (was 10: BEGIN, the backer, their signature, SAVEPOINT, the core's 4, RELEASE, COMMIT)",
  );
  assert.equal(fresh.isNew, true);
  const created = await signature(OTHER.email);
  assert.deepEqual({ signerId: created.signerId, displayName: created.displayName, isPublic: created.isPublic }, { signerId: OTHER.id, displayName: "Oto O.", isPublic: true });

  let back!: RecordedVote;
  assert.equal(await trips(async (db) => (back = await castBackerVote(db, { pair, backerId: OTHER.id, typed, isPublic: false, ipHash: null }))), 2, "existing backer vote (was 5)");
  assert.deepEqual(back, { ...fresh, isNew: false });
  const listed = await signature(OTHER.email);
  assert.deepEqual({ displayName: listed.displayName, isPublic: listed.isPublic }, { displayName: "Anonymous", isPublic: false });
});

test("the vote action's pair: the show and the person side by side (two statements in one wave; were two waves)", async () => {
  let resolved: { nomineeProfileId: string } | null = null;
  assert.deepEqual(await waves(async (db) => (resolved = await resolvePair(db, { podcastSlug: SHOW.slug, nominee: GUEST.slug }))), { statements: 2, peak: 2 });
  assert.equal(resolved!.nomineeProfileId, GUEST.id);
  assert.equal(await resolvePair(live, { podcastSlug: "no-such-show", nominee: GUEST.slug }), null);
  assert.equal(await resolvePair(live, { podcastSlug: SHOW.slug, nominee: "no-such-person" }), null);
});

test("a rally: one statement (was 3: the catalyst, the insert, the count); one per browser; the catalyst must be the show's", async () => {
  const rally = { podcastId: SHOW.id, catalystId: CATALYST.id, dedupeKey: "trips-browser-1" };
  let answer: unknown;
  assert.equal(await trips(async (db) => (answer = await recordRally(db, rally))), 1, "first rally");
  assert.deepEqual(answer, { rallyCount: 1, isNew: true });
  assert.equal(await trips(async (db) => (answer = await recordRally(db, rally))), 1, "repeat rally");
  assert.deepEqual(answer, { rallyCount: 1, isNew: false });
  assert.deepEqual(await recordRally(live, { ...rally, dedupeKey: "trips-browser-2" }), { rallyCount: 2, isNew: true });
  assert.equal(await codeOf(() => recordRally(live, { ...rally, podcastId: id(95), dedupeKey: "trips-browser-3" })), "catalyst_not_found", "another show's page");
  assert.equal(await codeOf(() => recordRally(live, { ...rally, catalystId: id(99), dedupeKey: "trips-browser-3" })), "catalyst_not_found");
  assert.deepEqual(await getRallyCount(live, { podcastId: SHOW.id, catalystId: CATALYST.id }), { rallyCount: 2 }, "a refused rally wrote nothing");
});

test("a topic upvote: one statement (was 2: the topic, the insert); again is not new; an unknown topic is not_found", async () => {
  const input = { topicId: TOPIC.id, voterId: FAN.id };
  let answer: unknown;
  assert.equal(await trips(async (db) => (answer = await voteTopic(db, input))), 1, "upvote");
  assert.deepEqual(answer, { voted: true, isNew: true });
  assert.equal(await trips(async (db) => (answer = await voteTopic(db, input))), 1, "upvote again");
  assert.deepEqual(answer, { voted: true, isNew: false });
  assert.equal(await trips((db) => unvoteTopic(db, input)), 1, "removed");
  assert.equal(await codeOf(() => voteTopic(live, { topicId: id(98), voterId: FAN.id })), "not_found");
  // Another key (an unknown voter) is not the topic's: the raw driver error, as before.
  assert.equal(await codeOf(() => voteTopic(live, { topicId: TOPIC.id, voterId: id(97) })), "23503");
});

test("the star: by the page's nominee id one statement (was 2 by slug, 3 when already starred); the slug variant still works", async () => {
  const byId = { profileId: FAN.id, podcastId: SHOW.id, identifier: GUEST.slug, nomineeProfileId: GUEST.id };
  let answer: { isNew: boolean; favorite?: { nominee_profile_id: string } } | undefined;
  assert.equal(await trips(async (db) => (answer = await addNominationFavorite(db, byId))), 1, "star");
  assert.deepEqual({ isNew: answer?.isNew, nominee: answer?.favorite?.nominee_profile_id }, { isNew: true, nominee: GUEST.id });
  assert.equal(await trips(async (db) => (answer = await addNominationFavorite(db, byId))), 1, "star again (was 3)");
  assert.equal(answer?.isNew, false);
  assert.equal(await trips((db) => ensureNominationFavorite(db, { profileId: FAN.id, ...pair })), 1, "the vote's star on a starred pair (was 2)");
  assert.equal(await trips((db) => removeNominationFavorite(db, byId)), 1, "unstar (was 2)");
  assert.equal(await isNominationFavorite(live, { profileId: FAN.id, ...pair }), false);
  assert.equal(await codeOf(() => addNominationFavorite(live, { ...byId, nomineeProfileId: id(96) })), "not_found", "an unknown nominee id, by its key");

  const bySlug = { profileId: FAN.id, podcastId: SHOW.id, identifier: GUEST.slug };
  assert.equal(await trips(async (db) => (answer = await addNominationFavorite(db, bySlug))), 2, "star by slug: the lookup, then the write");
  assert.equal(answer?.isNew, true);
  assert.equal(await codeOf(() => addNominationFavorite(live, { ...bySlug, identifier: "no-such-person" })), "not_found");
  assert.deepEqual(await removeNominationFavorite(live, bySlug), { removed: true });
  assert.equal(await trips((db) => ensureNominationFavorite(db, { profileId: FAN.id, ...pair })), 1, "the vote's star, new");
});

test("an episode save and the page view: one statement each (unchanged)", async () => {
  const save = { episodeId: EPISODE.id, profileId: FAN.id, kind: "favorite" as const };
  assert.equal(await trips((db) => saveEpisode(db, save)), 1);
  assert.equal(await trips((db) => unsaveEpisode(db, save)), 1);
  assert.equal(await trips((db) => recordPageView(db, { pair })), 1);
});
