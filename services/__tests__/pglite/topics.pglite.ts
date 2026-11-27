// `services/topics` against real SQL (PGlite, demo fixtures): `listTopicsWithStats` (the
// `get_topics_with_stats` port: filters, the total order, has_voted, the counts), `countTopicTabs`,
// `listTopicSpeakerNames`, and the writes (`createTopic`, `voteTopic`, `unvoteTopic`). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { profiles, topicComments, topicVotes, topics } from "@/db/schema";
import { countTopicTabs, createTopic, listTopicSpeakerNames, listTopicsWithStats, unvoteTopic, voteTopic, type TopicsWithStatsQuery } from "@/services/topics";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const topicRows = FIXTURES.topics as Row[];
const voteRows = FIXTURES.topic_votes as Row[];
const commentRows = FIXTURES.topic_comments as Row[];
const profileRows = FIXTURES.profiles as Row[];

const podcastId = String(topicRows[0].podcast_id);
const speakerProfileId = String(topicRows[0].speaker_profile_id);
const speakerXHandle = String(topicRows[0].speaker_x_handle);
const showTopics = topicRows.filter((t) => t.podcast_id === podcastId);
const ids = showTopics.map((t) => String(t.id));

const votesOf = (id: unknown) => voteRows.filter((v) => v.topic_id === id);
const ms = (v: unknown) => new Date(String(v)).getTime();
const nonAi = (t: Row) => (t.source === "ai" ? 0 : 1);

/** The RPC's ORDER BY: primary key desc, newest, non-AI first, id. */
function expected(rows: Row[], primary: (t: Row) => number): string[] {
  return [...rows]
    .sort((a, b) => primary(b) - primary(a) || ms(b.created_at) - ms(a.created_at) || nonAi(b) - nonAi(a) || String(a.id).localeCompare(String(b.id)))
    .map((t) => String(t.id));
}

async function list(q: TopicsWithStatsQuery) {
  return listTopicsWithStats(await getDemoDb(), q);
}

test("every topic, vote, comment and creator the query joins is loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: topics.id }).from(topics).where(eq(topics.podcastId, podcastId))).length, showTopics.length);
  assert.equal((await db.select({ id: topicVotes.id }).from(topicVotes).where(inArray(topicVotes.topicId, ids))).length, voteRows.filter((v) => ids.includes(String(v.topic_id))).length);
  assert.equal((await db.select({ id: topicComments.id }).from(topicComments).where(inArray(topicComments.topicId, ids))).length, commentRows.filter((c) => ids.includes(String(c.topic_id))).length);
  const creators = Array.from(new Set(showTopics.map((t) => String(t.creator_id))));
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.id, creators))).length, creators.length);
  assert.ok(showTopics.some((t) => t.source === "ai") && showTopics.some((t) => t.source !== "ai"));
});

test("most_upvoted: votes, then newest, then non-AI, then id; counts from the joined rows", async () => {
  const rows = await list({ podcastId });
  assert.deepEqual(rows.map((r) => r.id), expected(showTopics, (t) => votesOf(t.id).length));
  for (const r of rows) {
    assert.equal(r.votes_count, votesOf(r.id).length);
    assert.equal(r.comments_count, commentRows.filter((c) => c.topic_id === r.id).length);
    assert.equal(r.has_voted, false);
    const creator = profileRows.find((p) => p.id === r.creator_id);
    assert.equal(r.creator.id, r.creator_id);
    assert.equal(r.creator.first_name, creator?.first_name ?? null);
    assert.equal(r.creator.x_handle, creator?.x_handle ?? null);
  }
});

test("most_recent orders by created_at; trending by the window's votes", async () => {
  const recent = await list({ podcastId, sort: "most_recent" });
  assert.deepEqual(recent.map((r) => r.id), expected(showTopics, () => 0));

  const days = 365;
  const cutoff = Date.now() - days * 86_400_000;
  const periodOf = (t: Row) => votesOf(t.id).filter((v) => ms(v.created_at) >= cutoff).length;
  const trending = await list({ podcastId, sort: "trending", trendingDays: days });
  assert.deepEqual(trending.map((r) => r.id), expected(showTopics, periodOf));
  for (const r of trending) assert.equal(r.votes_count_period, periodOf(showTopics.find((t) => t.id === r.id)!));
});

test("has_voted is the viewer's own vote", async () => {
  const voter = String(voteRows[0].voter_id);
  const voted = new Set(voteRows.filter((v) => v.voter_id === voter).map((v) => String(v.topic_id)));
  const rows = await list({ podcastId, userId: voter });
  assert.ok(voted.size > 0 && voted.size < rows.length);
  for (const r of rows) assert.equal(r.has_voted, voted.has(r.id));
});

test("filters: type, speaker profile, speaker handle (any case), nomination, podcast", async () => {
  const questions = await list({ podcastId, type: "question" });
  assert.deepEqual(questions.map((r) => r.id), expected(showTopics.filter((t) => t.type === "question"), (t) => votesOf(t.id).length));
  assert.equal((await list({ speakerProfileId })).length, topicRows.filter((t) => t.speaker_profile_id === speakerProfileId).length);
  assert.equal((await list({ podcastId, speakerXHandle: speakerXHandle.toUpperCase() })).length, showTopics.length);
  assert.equal((await list({ podcastId, speakerXHandle: "@nobody" })).length, 0);
  assert.equal((await list({ nominationId: "00000000-0000-0000-0000-000000000000" })).length, 0);
  assert.equal((await list({ podcastId: "00000000-0000-0000-0000-000000000000" })).length, 0);
});

test("source: user keeps the non-AI rows in the same order; ai keeps only AI rows", async () => {
  const rows = await list({ podcastId, source: "user", limit: 3 });
  assert.deepEqual(rows.map((r) => r.id), expected(showTopics.filter((t) => t.source !== "ai"), (t) => votesOf(t.id).length).slice(0, 3));
  const ai = await list({ podcastId, source: "ai" });
  assert.deepEqual(ai.map((r) => r.id).sort(), showTopics.filter((t) => t.source === "ai").map((t) => String(t.id)).sort());
});

test("rows carry is_featured and the taxonomy the RPC left out", async () => {
  for (const r of await list({ podcastId })) {
    const fixture = showTopics.find((t) => t.id === r.id)!;
    assert.equal(r.is_featured, !!fixture.is_featured);
    assert.ok(Array.isArray(r.categories) && Array.isArray(r.tags));
  }
});

test("countTopicTabs counts every tab for the filter in one statement", async () => {
  const counts = await countTopicTabs(await getDemoDb(), { podcastId });
  assert.deepEqual(counts, {
    all: showTopics.length,
    statements: showTopics.filter((t) => t.type === "statement").length,
    questions: showTopics.filter((t) => t.type === "question").length,
    featured: showTopics.filter((t) => t.is_featured).length,
  });
  assert.deepEqual(await countTopicTabs(await getDemoDb(), { podcastId: "00000000-0000-0000-0000-000000000000" }), { all: 0, statements: 0, questions: 0, featured: 0 });
});

test("listTopicSpeakerNames names a speaker by their bare handle", async () => {
  const speaker = profileRows.find((p) => p.x_handle === speakerXHandle)!;
  const bare = speakerXHandle.replace(/^@/, "");
  const names = await listTopicSpeakerNames(await getDemoDb(), [bare.toUpperCase(), "nobody_here"]);
  assert.deepEqual(names, { [bare.toLowerCase()]: [speaker.first_name, speaker.last_name].filter(Boolean).join(" ") || speakerXHandle });
});

test("createTopic stores a show topic with its creator's upvote; an unknown show is not_found", async () => {
  const db = await getDemoDb();
  const creatorId = String(profileRows[0].id);
  const created = await createTopic(db, { creatorId, podcastId, title: "A PGlite question?", type: "question", speakerProfileId });
  assert.equal(created.type, "question");
  assert.equal(created.nomination_id, null);
  assert.equal(created.creator?.id, creatorId);
  const [row] = await db.select().from(topics).where(eq(topics.id, created.id));
  assert.equal(row.speakerProfileId, speakerProfileId);
  assert.equal(row.nominationId, null);
  const votes = await db.select().from(topicVotes).where(and(eq(topicVotes.topicId, created.id), eq(topicVotes.voterId, creatorId)));
  assert.equal(votes.length, 1);
  await assert.rejects(createTopic(db, { creatorId, podcastId: "00000000-0000-4000-8000-00000000dead", title: "x", type: "statement" }), { code: "not_found" });
});

test("voteTopic is idempotent; unvoteTopic removes it once; an unknown topic is not_found", async () => {
  const db = await getDemoDb();
  const topicId = String(showTopics[0].id);
  const voterId = String(profileRows.find((p) => !voteRows.some((v) => v.topic_id === topicId && v.voter_id === p.id))!.id);
  assert.deepEqual(await voteTopic(db, { topicId, voterId }), { voted: true, isNew: true });
  assert.deepEqual(await voteTopic(db, { topicId, voterId }), { voted: true, isNew: false });
  assert.deepEqual(await unvoteTopic(db, { topicId, voterId }), { voted: false, removed: true });
  assert.deepEqual(await unvoteTopic(db, { topicId, voterId }), { voted: false, removed: false });
  await assert.rejects(voteTopic(db, { topicId: "00000000-0000-4000-8000-00000000dead", voterId }), { code: "not_found" });
});

test("pages concatenate to the whole list; limit 0 is empty", async () => {
  const all = await list({ podcastId });
  const pages = [...(await list({ podcastId, limit: 3 })), ...(await list({ podcastId, limit: 3, offset: 3 })), ...(await list({ podcastId, limit: 3, offset: 6 }))];
  assert.deepEqual(pages.map((r) => r.id), all.map((r) => r.id));
  assert.deepEqual(await list({ podcastId, limit: 0 }), []);
});

test("on equal votes and time, non-AI comes first, then id", async () => {
  const db = await getDemoDb();
  const other = String((FIXTURES.podcasts as Row[]).find((p) => !topicRows.some((t) => t.podcast_id === p.id))!.id);
  const at = "2026-07-01T00:00:00Z";
  const row = (id: string, source: string) => ({ id, podcastId: other, type: "statement", title: id, creatorId: speakerProfileId, source, createdAt: at, updatedAt: at });
  await db.insert(topics).values([row("00000000-0000-4000-8000-000000000001", "ai"), row("00000000-0000-4000-8000-000000000003", "user"), row("00000000-0000-4000-8000-000000000002", "user")]);
  const rows = await list({ podcastId: other });
  assert.deepEqual(rows.map((r) => r.id), ["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000001"]);
});
