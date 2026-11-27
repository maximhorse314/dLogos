// The marketing pages' showcase reads against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcasts as podcastsTable, profiles as profilesTable, topics as topicsTable, topicVotes } from "@/db/schema";
import {
  countPodcastActivity,
  getSpeakerTotals,
  isShowcaseFan,
  listNominationVoters,
  listPairTopics,
  listProfileCategories,
  listQuestions,
  listRecentPublicVoters,
  listSpeakerQuestions,
  listVoteComments,
} from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profiles = FIXTURES.profiles as Row[];
const topicRows = FIXTURES.topics as Row[];
const votes = FIXTURES.topic_votes as Row[];
const podcasts = FIXTURES.podcasts as Row[];

const isPublic = (s: Row) => s.is_public !== false;
const fanOk = (p: Row | undefined) => isShowcaseFan({ email: (p?.email as string) ?? null, username: (p?.username as string) ?? null });
const signerIds = Array.from(new Set(signatures.filter((s) => s.signer_id && isPublic(s)).map((s) => String(s.signer_id))));
const pair = (s: Row) => `${s.podcast_id}:${s.nominee_profile_id}`;
const topPair = Array.from(new Set(signatures.map(pair))).sort(
  (a, b) => signatures.filter((s) => pair(s) === b).length - signatures.filter((s) => pair(s) === a).length,
)[0];
const [topPodcastId, topNomineeId] = topPair.split(":");

/** The demo profiles carry no photos; give the signers one so the photo filter has rows to keep. */
async function db() {
  const handle = await getDemoDb();
  await handle.update(profilesTable).set({ imageUrl: "https://example.com/face.jpg" }).where(inArray(profilesTable.id, signerIds));
  return handle;
}

test("the fixture rows the reads join are loaded", async () => {
  const handle = await getDemoDb();
  assert.equal((await handle.select({ id: nominationSignatures.id }).from(nominationSignatures)).length, signatures.length, "signatures");
  assert.equal((await handle.select({ id: profilesTable.id }).from(profilesTable)).length, profiles.length, "profiles");
  assert.equal((await handle.select({ id: topicsTable.id }).from(topicsTable)).length, topicRows.length, "topics");
  assert.equal((await handle.select({ id: topicVotes.id }).from(topicVotes)).length, votes.length, "topic votes");
  assert.equal((await handle.select({ id: podcastsTable.id }).from(podcastsTable)).length, podcasts.length, "podcasts");
  assert.ok(signerIds.length > 0 && topicRows.length > 0);
});

test("recent public voters: fans with a photo, newest vote first, one entry each", async () => {
  const result = await listRecentPublicVoters(await db(), { scan: 100 });
  const fans = result;
  const expected = signerIds.filter((id) => fanOk(profiles.find((p) => p.id === id)));
  assert.ok(fans.length > 0);
  assert.deepEqual(new Set(fans.map((f) => f.id)), new Set(expected));
  assert.equal(new Set(fans.map((f) => f.id)).size, fans.length);
  const lastVote = (id: string) => Math.max(...signatures.filter((s) => s.signer_id === id && isPublic(s)).map((s) => Date.parse(String(s.created_at))));
  assert.ok(fans.every((f, i) => i === 0 || lastVote(fans[i - 1].id) >= lastVote(f.id)));
  assert.ok(fans.every((f) => f.name && f.imageUrl));
});

test("a nomination's voters stay on that nomination", async () => {
  const result = await listNominationVoters(await db(), { keys: [{ podcastId: topPodcastId, nomineeProfileId: topNomineeId }], perKey: 3 });
  const fans = result.get(topPair) ?? [];
  const onPair = new Set(signatures.filter((s) => pair(s) === topPair && s.signer_id && isPublic(s)).map((s) => String(s.signer_id)));
  assert.ok(fans.length > 0 && fans.length <= 3);
  assert.ok(fans.every((f) => onPair.has(f.id)));
  const none = await listNominationVoters(await db(), { keys: [], perKey: 3 });
  assert.equal(none.size, 0);
});

test("questions and pair topics carry their upvotes; seeded ones only when asked", async () => {
  const handle = await db();
  const filed = await listQuestions(handle, { seeded: false, scan: 100 });
  const seeded = await listQuestions(handle, { seeded: true, scan: 100 });
  const questions = topicRows.filter((t) => t.type === "question");
  assert.equal(filed.length + seeded.length, questions.filter((t) => fanOk(profiles.find((p) => p.id === t.creator_id)) || t.source === "ai").length);
  for (const q of [...filed, ...seeded]) {
    const row = questions.find((t) => t.title === q.title)!;
    assert.equal(q.votes, votes.filter((v) => v.topic_id === row.id).length);
  }
  const fanTopics = topicRows.filter((t) => t.source !== "ai" && t.podcast_id && t.speaker_x_handle);
  const pairs = await listPairTopics(handle, {
    podcastIds: fanTopics.map((t) => String(t.podcast_id)),
    handles: fanTopics.map((t) => String(t.speaker_x_handle)),
  });
  assert.ok(pairs.length > 0);
  assert.ok(pairs.every((t) => !t.handle.startsWith("@") && fanTopics.some((f) => f.title === t.title)));
});

test("a speaker's questions, totals and categories", async () => {
  const handle = await db();
  const asked = topicRows.find((t) => t.type === "question" && t.speaker_profile_id && t.podcast_id)!;
  const questions = await listSpeakerQuestions(handle, { profileId: String(asked.speaker_profile_id), podcastIds: [String(asked.podcast_id)] });
  assert.ok(questions.some((q) => q.id === asked.id && q.filed === (asked.source !== "ai")));
  const totals = await getSpeakerTotals(handle, [topNomineeId]);
  const mine = signatures.filter((s) => s.nominee_profile_id === topNomineeId);
  assert.ok(mine.some((s) => s.is_public === false), "a private vote to count");
  assert.equal(totals.get(topNomineeId)?.votes, mine.length);
  assert.equal(totals.get(topNomineeId)?.shows, new Set(mine.map((s) => s.podcast_id)).size);
  assert.equal(totals.get(topNomineeId)?.fans, new Set(mine.map((s) => s.signer_id ?? s.email)).size);
  const cats = await listProfileCategories(handle, [topNomineeId]);
  assert.ok(cats.has(topNomineeId));
});

test("vote comments on the asked nominations only", async () => {
  const result = await listVoteComments(await db(), { podcastIds: [topPodcastId], nomineeIds: [topNomineeId] });
  const expected = signatures.filter((s) => pair(s) === topPair && s.comment && fanOk(profiles.find((p) => p.id === s.signer_id)));
  assert.equal(result.length, expected.length);
  assert.ok(result.every((c) => c.podcastId === topPodcastId && c.nomineeProfileId === topNomineeId && c.comment));
});

test("a show's activity counts every vote (private ones included), nominee, topic and question", async () => {
  const unknown = "00000000-0000-4000-8000-000000000000";
  const result = await countPodcastActivity(await getDemoDb(), [topPodcastId, unknown]);
  const counts = result.get(topPodcastId)!;
  const show = signatures.filter((s) => s.podcast_id === topPodcastId);
  assert.ok(show.some((s) => s.is_public === false), "a private vote to count");
  assert.equal(counts.votes, show.length);
  assert.equal(counts.nominations, new Set(show.map((s) => s.nominee_profile_id)).size);
  assert.equal(counts.questions, topicRows.filter((t) => t.podcast_id === topPodcastId && t.type === "question").length);
  assert.equal(counts.statements, topicRows.filter((t) => t.podcast_id === topPodcastId && t.type === "statement").length);
  assert.equal(result.has(unknown), false);
});
