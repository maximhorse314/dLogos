// The milestone poster's data (services/milestones/posting.ts, run by ops-runner's milestone-post
// and milestone-reconcile jobs) against real SQL (PGlite, demo schema): the event and its post rows,
// the mute key, the board's detector order, the sent-threshold read and the boot reaper.
// `npm run test:pglite`; each file runs in its own process, so the rows below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { milestoneEntityOverrides, milestoneEvents, milestonePosts, milestoneRules, nominationSignatures, podcasts, profiles } from "@/db/schema";
import {
  getLatestMilestonePost,
  getLeaderboardTopThree,
  getMilestoneEvent,
  getMilestoneOverride,
  insertMilestonePost,
  listAmbiguousMilestonePosts,
  markMilestonePostSent,
  maxSentMilestoneThreshold,
  reapStaleMilestonePosts,
  updateMilestoneEvent,
} from "@/services/milestones";

const SHOW = "00000000-0000-4000-9400-000000000001";
const P = (n: number) => `00000000-0000-4000-9400-00000000001${n}`;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

async function seed() {
  const db = await getDemoDb();
  await db.insert(podcasts).values({ id: SHOW, name: "Milestone Show", slug: "milestone-show-ms0001" }).onConflictDoNothing();
  await db
    .insert(profiles)
    .values([1, 2, 3, 4].map((n) => ({ id: P(n), slug: `person-${n}-ms000${n}`, firstName: `Person${n}`, lastName: "Milestone", xHandle: `@person${n}ms`, profileType: "reserved" })))
    .onConflictDoNothing();
  await db
    .insert(milestoneRules)
    .values([
      { ruleKey: "nomination.votes", entityType: "nomination", enabled: true, ladder: [100, 1000] },
      { ruleKey: "podcast.new_nomination", entityType: "podcast", enabled: true },
    ])
    .onConflictDoNothing();
  return db;
}

test("the board ranks by votes, ties by nominee id, and needs three nominees", async () => {
  const db = await seed();
  assert.equal(await getLeaderboardTopThree(db, { podcastId: SHOW }), null);
  const votes = (profileId: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({ podcastId: SHOW, nomineeProfileId: profileId, email: `v${i}-${profileId.slice(-2)}@example.com`, firstName: "V", lastName: `${i}`, inviteCode: `MS${profileId.slice(-2)}${i}`, signatureNumber: i + 1 }));
  await db.insert(nominationSignatures).values([...votes(P(4), 3), ...votes(P(2), 2), ...votes(P(3), 2), ...votes(P(1), 1)]);
  const board = await getLeaderboardTopThree(db, { podcastId: SHOW });
  assert.deepEqual(board?.ids, [P(4), P(2), P(3)]);
  assert.deepEqual(board?.names, ["Person4 Milestone", "Person2 Milestone", "Person3 Milestone"]);
});

test("an event's posts: written posting, the latest read back, sent, and its threshold counted", async () => {
  const db = await seed();
  const [event] = await db
    .insert(milestoneEvents)
    .values({ ruleKey: "nomination.votes", entityType: "nomination", podcastId: SHOW, profileId: P(1), threshold: 100, metricValue: "101", dedupeKey: "ms-test-1", status: "claimed" })
    .returning({ id: milestoneEvents.id });
  const read = await getMilestoneEvent(db, { id: event.id });
  assert.equal(read?.metric_value, 101);
  assert.match(read?.created_at ?? "", ISO);

  assert.equal(await getLatestMilestonePost(db, { eventId: event.id }), null);
  const post = await insertMilestonePost(db, {
    event_id: event.id, rule_key: "nomination.votes" as never, entity_type: "nomination", podcast_id: SHOW, profile_id: P(1),
    content: "100 votes", content_hash: "h1", card_url: null, is_test: false, source: "auto", posted_by: null,
  });
  assert.equal((await getLatestMilestonePost(db, { eventId: event.id }))?.status, "posting");
  await markMilestonePostSent(db, { id: post.id, tweetId: "999" });
  await updateMilestoneEvent(db, { id: event.id, patch: { status: "done", done_at: new Date().toISOString() } });
  assert.equal((await getMilestoneEvent(db, { id: event.id }))?.status, "done");

  const ref = { kind: "nomination" as const, podcastId: SHOW, profileId: P(1) };
  assert.equal(await maxSentMilestoneThreshold(db, { ruleKey: "nomination.votes", ref, sinceIso: "2000-01-01T00:00:00Z" }), 100);
  assert.equal(await maxSentMilestoneThreshold(db, { ruleKey: "nomination.votes", ref: { ...ref, profileId: P(2) }, sinceIso: "2000-01-01T00:00:00Z" }), null);
});

test("a mute is keyed on the rule's kind: a podcast mute matches the podcast alone", async () => {
  const db = await seed();
  await db.insert(milestoneEntityOverrides).values({ ruleKey: "podcast.new_nomination", entityType: "podcast", podcastId: SHOW, profileId: null, muted: true });
  assert.equal((await getMilestoneOverride(db, { ruleKey: "podcast.new_nomination", ref: { kind: "podcast", podcastId: SHOW, profileId: null } }))?.muted, true);
  assert.equal(await getMilestoneOverride(db, { ruleKey: "podcast.new_nomination", ref: { kind: "nomination", podcastId: SHOW, profileId: P(1) } }), null);
});

test("the boot reaper moves old posting rows to ambiguous, and the sweep lists them", async () => {
  const db = await seed();
  const [old] = await db
    .insert(milestonePosts)
    .values({ entityType: "podcast", podcastId: SHOW, content: "old", contentHash: "h-old", status: "posting", source: "auto", createdAt: "2026-01-01T00:00:00Z" })
    .returning({ id: milestonePosts.id });
  await db.insert(milestonePosts).values({ entityType: "podcast", podcastId: SHOW, content: "new", contentHash: "h-new", status: "posting", source: "auto" });
  assert.equal(await reapStaleMilestonePosts(db, { olderThanIso: "2026-06-01T00:00:00Z" }), 1);
  const ambiguous = await listAmbiguousMilestonePosts(db, { olderThanIso: "2026-06-01T00:00:00Z", newerThanIso: "2025-01-01T00:00:00Z" });
  assert.deepEqual(ambiguous.map((p) => p.id), [old.id]);
  assert.match(ambiguous[0].created_at, ISO);
});
