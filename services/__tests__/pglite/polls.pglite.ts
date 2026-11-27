// The polls' Drizzle reads and the vote against real SQL (PGlite). `npm run test:pglite`.
// The test writes its own rows (a show and a speaker of its own, two public polls and a hidden one,
// their options, a signed-in fixture fan's vote) and reads only those, so the demo's poll fixtures
// (mocks/demo/fixtures/polls.ts) never change its numbers; the last test checks those fixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcasts as podcastsTable, pollOptions, polls, pollVotes, profiles as profilesTable } from "@/db/schema";
import { castVote, countPollVotes, getPublicPoll, getViewerVotes, isValidPollSlug, listPublicPolls } from "@/services/polls";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { DEMO_POLL_SLUGS } from "@/mocks/demo/fixtures/polls";

type Row = Record<string, unknown>;
const show = { id: "00000000-0000-4000-9400-000000000001", name: "Polls Test Show", slug: "polls-test-show-pt0001" };
const speaker = { id: "00000000-0000-4000-9400-000000000002", slug: "ada-pollstest-pt0002", firstName: "Ada", lastName: "Pollstest", profileType: "reserved" };
const fan = (FIXTURES.profiles as Row[]).find((p) => p.profile_type === "user")!;

const IDS = {
  open: "11111111-1111-4111-8111-000000000001",
  decided: "11111111-1111-4111-8111-000000000002",
  hidden: "11111111-1111-4111-8111-000000000003",
  a: "22222222-2222-4222-8222-000000000001",
  b: "22222222-2222-4222-8222-000000000002",
  c: "22222222-2222-4222-8222-000000000003",
  h: "22222222-2222-4222-8222-000000000004",
};
const OWN_POLLS = [IDS.open, IDS.decided, IDS.hidden];

async function db() {
  const handle = await getDemoDb();
  const [{ n }] = (await handle.select({ n: polls.id }).from(polls).where(eq(polls.id, IDS.open)).limit(1)).map((r) => ({ n: r.n })).concat([{ n: "" }]);
  if (n) return handle;
  await handle.insert(podcastsTable).values(show).onConflictDoNothing();
  await handle.insert(profilesTable).values(speaker).onConflictDoNothing();
  const base = { kind: "guest", archetype: "who_next", stake: "The next booking", source: "admin" };
  await handle.insert(polls).values([
    { id: IDS.open, slug: "who-next-on-the-show-aaaaaa", question: "Who next on the show?", subjectPodcastId: String(show.id), status: "open", votesCount: 3, ...base },
    { id: IDS.decided, slug: "who-should-face-the-speaker-bbbbbb", question: "Who should face the speaker?", subjectSpeakerId: String(speaker.id), status: "decided", decidedAt: "2026-10-01T00:00:00Z", votesCount: 1, ...base },
    { id: IDS.hidden, slug: "a-hidden-poll-cccccc", question: "A hidden poll?", subjectPodcastId: String(show.id), status: "hidden", votesCount: 9, ...base },
  ]);
  await handle.insert(pollOptions).values([
    { id: IDS.a, pollId: IDS.open, position: 1, label: "Option A", votesCount: 2 },
    { id: IDS.b, pollId: IDS.open, position: 2, label: "Option B", votesCount: 1, optionProfileId: String(speaker.id) },
    { id: IDS.c, pollId: IDS.decided, position: 1, label: "Option C", votesCount: 1, isWinner: true },
    { id: IDS.h, pollId: IDS.hidden, position: 1, label: "Option H" },
  ]);
  await handle.insert(pollVotes).values({ pollId: IDS.decided, optionId: IDS.c, profileId: String(fan.id) });
  return handle;
}

test("the rows the polls join are loaded", async () => {
  const handle = await db();
  assert.equal((await handle.select({ id: podcastsTable.id }).from(podcastsTable).where(eq(podcastsTable.id, String(show.id)))).length, 1);
  assert.equal((await handle.select({ id: profilesTable.id }).from(profilesTable).where(eq(profilesTable.id, String(speaker.id)))).length, 1);
  assert.equal((await handle.select({ id: polls.id }).from(polls).where(inArray(polls.id, OWN_POLLS))).length, 3);
  assert.equal((await handle.select({ id: pollOptions.id }).from(pollOptions).where(inArray(pollOptions.pollId, OWN_POLLS))).length, 4);
  assert.equal((await handle.select({ id: pollVotes.id }).from(pollVotes).where(inArray(pollVotes.pollId, OWN_POLLS))).length, 1);
});

test("the board: public polls only, most votes first, with subjects, options and faces", async () => {
  const list = (await listPublicPolls(await db(), { limit: 48 })).filter((p) => OWN_POLLS.includes(p.id));
  assert.deepEqual(list.map((p) => p.id), [IDS.open, IDS.decided]);
  const [open, decided] = list;
  assert.equal(open.subject?.type, "podcast");
  assert.equal(open.subject?.name, show.name);
  assert.deepEqual(open.options.map((o) => o.id), [IDS.a, IDS.b]);
  assert.equal(open.options[1].entity?.type, "speaker");
  assert.equal(decided.subject?.type, "speaker");
  assert.equal(decided.voters?.[0]?.id, fan.id);
  const bySubject = await listPublicPolls(await db(), { subject: { type: "podcast", id: String(show.id) }, excludeId: IDS.open, limit: 4 });
  assert.deepEqual(bySubject, []);
});

test("a poll by slug; a hidden or unknown one is none", async () => {
  const handle = await db();
  assert.equal((await getPublicPoll(handle, "who-next-on-the-show-aaaaaa"))?.id, IDS.open);
  assert.equal(await getPublicPoll(handle, "a-hidden-poll-cccccc"), null);
  assert.equal(await getPublicPoll(handle, "no-such-poll-dddddd"), null);
});

test("live counts and the viewer's own votes", async () => {
  const handle = await db();
  const counts = await countPollVotes(handle, [IDS.open]);
  assert.equal(counts.get(IDS.open)?.votes, 3);
  assert.deepEqual(counts.get(IDS.open)?.options, { [IDS.a]: 2, [IDS.b]: 1 });
  const mine = await getViewerVotes(handle, [IDS.open, IDS.decided], { profileId: String(fan.id), anonId: null });
  assert.equal(mine.get(IDS.decided), IDS.c);
  assert.equal(mine.has(IDS.open), false);
});

test("a vote: recorded once, then the first choice stands; closed polls and stray options refused", async () => {
  const handle = await db();
  const anonId = "anon-test-voter-0001";
  const first = await castVote(handle, { pollId: IDS.open, optionId: IDS.a, profileId: null, anonId });
  assert.deepEqual(first, { recorded: true, optionId: IDS.a });
  const again = await castVote(handle, { pollId: IDS.open, optionId: IDS.b, profileId: null, anonId });
  assert.deepEqual(again, { recorded: false, optionId: IDS.a });
  await assert.rejects(castVote(handle, { pollId: IDS.decided, optionId: IDS.c, profileId: null, anonId }), { code: "poll_closed" });
  await assert.rejects(castVote(handle, { pollId: IDS.open, optionId: IDS.c, profileId: null, anonId: "anon-test-voter-0002" }), { code: "poll_option_mismatch" });
  await assert.rejects(castVote(handle, { pollId: IDS.open, optionId: IDS.a, profileId: null, anonId: null }), { code: "poll_no_voter" });
  assert.equal((await getViewerVotes(handle, [IDS.open], { profileId: null, anonId })).get(IDS.open), IDS.a);
});

test("the demo's poll fixtures: all loaded, counts equal to the votes, the top poll's three related and faces", async () => {
  const handle = await getDemoDb();
  const fixturePolls = FIXTURES.polls as Row[];
  const ids = fixturePolls.map((p) => String(p.id));
  // Every fixture row landed (the loader keeps a row the constraints reject out, silently).
  assert.equal((await handle.select({ id: polls.id }).from(polls).where(inArray(polls.id, ids))).length, fixturePolls.length);
  assert.equal((await handle.select({ id: pollOptions.id }).from(pollOptions).where(inArray(pollOptions.pollId, ids))).length, (FIXTURES.poll_options as Row[]).length);
  assert.equal((await handle.select({ id: pollVotes.id }).from(pollVotes).where(inArray(pollVotes.pollId, ids))).length, (FIXTURES.poll_votes as Row[]).length);
  for (const p of fixturePolls) assert.ok(isValidPollSlug(String(p.slug)), `slug ${p.slug}`);

  // No triggers in the demo: the stored counters are the vote rows.
  const votes = await handle.select({ pollId: pollVotes.pollId, optionId: pollVotes.optionId }).from(pollVotes).where(inArray(pollVotes.pollId, ids));
  const counts = await countPollVotes(handle, ids);
  for (const id of ids) {
    assert.equal(counts.get(id)?.votes, votes.filter((v) => v.pollId === id).length, `poll ${id}`);
    for (const [optionId, n] of Object.entries(counts.get(id)?.options ?? {})) assert.equal(n, votes.filter((v) => v.optionId === optionId).length, `option ${optionId}`);
  }

  const top = await getPublicPoll(handle, DEMO_POLL_SLUGS.top);
  assert.ok(top && top.status === "open" && top.subject?.type === "podcast");
  assert.equal(top.voters?.length, 4);
  const related = await listPublicPolls(handle, { subject: { type: "podcast", id: top.subject.id }, excludeId: top.id, limit: 3 });
  assert.equal(related.length, 3);
  assert.ok(related.every((p) => p.votesCount < top.votesCount));
  assert.equal(new Set([top.votesCount, ...related.map((p) => p.votesCount)]).size, 4);
  // Maya, the fan who signs in on the demo journey, has voted on it.
  const maya = (FIXTURES.profiles as Row[]).find((p) => p.first_name === "Maya")!;
  assert.ok((await getViewerVotes(handle, [top.id], { profileId: String(maya.id), anonId: null })).has(top.id));
  assert.equal((await getPublicPoll(handle, DEMO_POLL_SLUGS.speaker))?.subject?.type, "speaker");
  assert.equal((await getPublicPoll(handle, DEMO_POLL_SLUGS.nomination))?.subject?.type, "nomination");
  assert.equal(await getPublicPoll(handle, DEMO_POLL_SLUGS.hidden), null);
  assert.equal(await getPublicPoll(handle, DEMO_POLL_SLUGS.draft), null);
});
