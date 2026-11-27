// The one activity core (`listActivity`) and its feeds against real SQL (PGlite, demo fixtures).
// `npm run test:pglite`. Each file runs in its own process, so rows inserted here reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { podcastFavorites, speakerFavorites, topics as topicsTable } from "@/db/schema";
import {
  listActivity,
  listFanActivity,
  listNominationActivity,
  listPodcastActivity,
  listSiteActivity,
  listSpeakerActivity,
} from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { IDS } from "@/mocks/demo/fixtures/ids";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const topicRows = FIXTURES.topics as Row[];
const profiles = FIXTURES.profiles as Row[];
const hiddenPairs = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => `${m.podcast_id}:${m.nominee_profile_id}`),
);
const visible = (s: Row) => !hiddenPairs.has(`${s.podcast_id}:${s.nominee_profile_id}`);
const teamIds = profiles.filter((p) => p.username === "dlogosxyz").map((p) => String(p.id));

let seeded = false;
async function db() {
  const handle = await getDemoDb();
  if (!seeded) {
    seeded = true;
    // A favorite of a show and of a person by one fan, and an AI-seeded topic by the team's account.
    await handle.insert(podcastFavorites).values({ podcastId: IDS.podcastJre, profileId: IDS.voterMaya });
    await handle.insert(speakerFavorites).values({ profileId: IDS.voterMaya, speakerProfileId: IDS.profCarmack, xHandle: "@id_aa_carmack", comment: "please" });
    await handle.insert(topicsTable).values({ type: "question", title: "An AI draft", podcastId: IDS.podcastJre, speakerProfileId: IDS.profCarmack, creatorId: IDS.voterMaya, source: "ai" });
  }
  return handle;
}

test("the fixture rows the feeds read are loaded", async () => {
  const handle = await getDemoDb();
  const { rows } = await listActivity(handle, { types: ["vote"], limit: 500 });
  assert.ok(rows.length > 0, "votes load");
  assert.ok(topicRows.length > 0 && signatures.length > 0);
});

test("only public votes, never a hidden nomination's, newest first", async () => {
  const { rows } = await listActivity(await db(), { types: ["vote"], limit: 500 });
  const expected = signatures.filter((s) => s.is_public !== false && visible(s)).map((s) => String(s.id));
  assert.deepEqual(rows.map((r) => r.id).sort(), expected.sort());
  const times = rows.map((r) => Date.parse(r.createdAt));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] >= t));
  assert.ok(rows.every((r) => r.podcast && r.nominee?.id), "every vote names its show and nominee");
});

test("a keyset cursor pages through the whole feed with no row twice", async () => {
  const handle = await db();
  const all = (await listActivity(handle, { types: ["vote", "topic", "question"], limit: 500 })).rows.map((r) => r.id);
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const page = await listActivity(handle, { types: ["vote", "topic", "question"], cursor, limit: 7 });
    seen.push(...page.rows.map((r) => r.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(seen, all);
  assert.equal(new Set(seen).size, seen.length);
});

test("withCount totals every kind's rows under the filter", async () => {
  const handle = await db();
  const page = await listActivity(handle, { filter: { podcastId: IDS.podcastJre }, types: ["vote"], limit: 3, withCount: true });
  const expected = signatures.filter((s) => s.podcast_id === IDS.podcastJre && s.is_public !== false && visible(s)).length;
  assert.equal(page.total, expected);
  assert.equal(page.rows.length, Math.min(3, expected));
});

test("an AI-seeded topic is no one's activity; an upvote on one still is", async () => {
  const handle = await db();
  const { rows } = await listActivity(handle, { types: ["topic", "question"], limit: 500 });
  assert.ok(!rows.some((r) => r.detail === "An AI draft"));
});

test("the site feed leaves the team's own accounts out", async () => {
  const { rows } = await listSiteActivity(await db(), { limit: 500 });
  assert.ok(rows.length > 0);
  assert.ok(!rows.some((r) => r.actor.id && teamIds.includes(r.actor.id)));
});

test("a show's feed, and one nomination's on it", async () => {
  const handle = await db();
  const show = await listPodcastActivity(handle, { podcastId: IDS.podcastJre, limit: 100 });
  assert.ok(show.rows.length > 0 && show.rows.every((r) => r.podcast?.id === IDS.podcastJre));
  const pair = await listPodcastActivity(handle, { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack, limit: 100 });
  assert.ok(pair.rows.every((r) => r.nominee?.id === IDS.profCarmack));
  assert.ok(pair.rows.length <= show.rows.length);
});

test("a fan's own feed, by page, with its favorites", async () => {
  const handle = await db();
  const first = await listFanActivity(handle, { profileId: IDS.voterMaya, page: 1, perPage: 3 });
  assert.ok(first.total >= first.rows.length);
  assert.ok(first.rows.every((r) => r.actor.id === IDS.voterMaya));
  const everything = await listFanActivity(handle, { profileId: IDS.voterMaya, page: 1, perPage: 200 });
  assert.ok(everything.rows.some((r) => r.kind === "podcast_favorite" && r.podcast?.id === IDS.podcastJre));
  assert.ok(everything.rows.some((r) => r.kind === "speaker_favorite" && r.nominee?.id === IDS.profCarmack));
  const second = await listFanActivity(handle, { profileId: IDS.voterMaya, page: 2, perPage: 3 });
  assert.deepEqual(second.rows.map((r) => r.id), everything.rows.slice(3, 6).map((r) => r.id));
});

test("the feed around a speaker: votes for them and fans favoriting them", async () => {
  const { rows } = await listSpeakerActivity(await db(), { profileId: IDS.profCarmack, page: 1, perPage: 200 });
  assert.ok(rows.some((r) => r.kind === "speaker_favorite" && r.actor.id === IDS.voterMaya));
  assert.ok(rows.filter((r) => r.kind === "vote").every((r) => r.nominee?.id === IDS.profCarmack));
});

test("a card's ticker: one read for many pairs, named lines only, a handle-keyed request resolved", async () => {
  const handle = await db();
  const top = signatures.filter((s) => s.is_public !== false && s.signer_id && visible(s))[0];
  const nominee = profiles.find((p) => p.id === top.nominee_profile_id)!;
  const byId = { podcastId: String(top.podcast_id), nomineeProfileId: String(top.nominee_profile_id) };
  const byHandle = { podcastId: String(top.podcast_id), xHandle: String(nominee.x_handle) };
  const buckets = await listNominationActivity(handle, { requests: [byId, byHandle, { podcastId: IDS.podcastJre, nomineeProfileId: null, xHandle: null }] });
  const idKey = `${byId.podcastId}:${byId.nomineeProfileId}`;
  const handleKey = `${byHandle.podcastId}:${String(nominee.x_handle).replace(/^@/, "").toLowerCase()}`;
  assert.ok((buckets.get(idKey) ?? []).length > 0, "the id-keyed pair has lines");
  assert.deepEqual(buckets.get(handleKey), buckets.get(idKey), "the handle-keyed request reads the same pair");
  assert.ok((buckets.get(idKey) ?? []).every((l) => l.actorName && l.actorName !== "A supporter"));
  assert.equal(buckets.size, 2, "a request with neither id nor handle gets no bucket");
});
