// Podcast managers and the manager write scope against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { episodes, podcasts, topics } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { addManager, canManage, listManagers, managesAnyPodcast, opsStayInPodcast, removeManager } from "@/services/podcasts";
import type { WriteOp } from "@/services/opsRunner/client";

const code = (c: string) => (e: unknown) => isAppError(e) && e.code === c;

test("grants: add (normalized), list, check, refuse duplicates and bad input, remove scoped to the podcast", async () => {
  const db = await getDemoDb();
  const [a, b] = await db.select({ id: podcasts.id }).from(podcasts).limit(2);
  assert.ok(a && b, "two demo podcasts are loaded");

  assert.equal(await canManage(db, { actor: { email: "host@show.fm" }, podcastId: a.id }), false);
  assert.equal(await managesAnyPodcast(db, { email: "host@show.fm" }), false);

  const added = await addManager(db, { podcastId: a.id, email: "  Host@Show.FM ", addedByEmail: "Ops@dlogos.xyz" });
  assert.equal(added.email, "host@show.fm");
  assert.equal(added.addedByEmail, "ops@dlogos.xyz");
  assert.deepEqual((await listManagers(db, { podcastId: a.id })).map((m) => m.email), ["host@show.fm"]);
  assert.equal(await canManage(db, { actor: { email: "HOST@show.fm" }, podcastId: a.id }), true);
  assert.equal(await canManage(db, { actor: { email: "host@show.fm" }, podcastId: b.id }), false);
  assert.equal(await canManage(db, { actor: { email: null }, podcastId: a.id }), false);
  assert.equal(await canManage(db, { actor: { email: "host@show.fm" }, podcastId: null }), false);
  assert.equal(await managesAnyPodcast(db, { email: "host@show.fm" }), true);

  await assert.rejects(addManager(db, { podcastId: a.id, email: "host@show.fm", addedByEmail: "x@dlogos.xyz" }), code("already_manager"));
  await assert.rejects(addManager(db, { podcastId: a.id, email: "nope", addedByEmail: "x@dlogos.xyz" }), code("invalid_input"));
  await assert.rejects(
    addManager(db, { podcastId: "00000000-0000-4000-8000-00000000dead", email: "x@show.fm", addedByEmail: "x@dlogos.xyz" }),
    code("not_found"),
  );

  await assert.rejects(removeManager(db, { podcastId: b.id, email: "host@show.fm" }), code("not_a_manager"));
  assert.deepEqual(await removeManager(db, { podcastId: a.id, email: "Host@show.fm" }), { email: "host@show.fm" });
  assert.equal(await canManage(db, { actor: { email: "host@show.fm" }, podcastId: a.id }), false);
});

test("scope: id-matched rows are read and must all be this podcast's; breakdown rows go through their episode", async () => {
  const db = await getDemoDb();
  const topicRows = await db.select({ id: topics.id, podcastId: topics.podcastId }).from(topics);
  const withPodcast = topicRows.filter((t) => t.podcastId);
  assert.ok(withPodcast.length >= 1, "a demo topic with a podcast is loaded");
  const own = withPodcast[0];
  const podcastId = own.podcastId!;
  const foreign = topicRows.find((t) => t.podcastId && t.podcastId !== podcastId);

  const update = (id: string): WriteOp => ({ table: "topics", action: "update", values: {}, match: { id } });
  assert.equal(await opsStayInPodcast(db, { ops: [update(own.id), { table: "topics", action: "delete", match: { id: own.id } }], podcastId }), true);
  if (foreign) assert.equal(await opsStayInPodcast(db, { ops: [update(own.id), update(foreign.id)], podcastId }), false);
  assert.equal(await opsStayInPodcast(db, { ops: [update("00000000-0000-4000-8000-00000000beef")], podcastId }), false, "a missing id is refused");
  assert.equal(await opsStayInPodcast(db, { ops: [{ table: "no_such_table", action: "delete", match: { id: own.id } }], podcastId }), false);

  const [episode] = await db.select({ id: episodes.id, podcastId: episodes.podcastId }).from(episodes).limit(1);
  assert.ok(episode, "a demo episode is loaded");
  const breakdown: WriteOp[] = [
    { table: "episodes", action: "update", values: { ai_summary: "s" }, match: { id: episode.id, podcast_id: episode.podcastId } },
    { table: "episode_takeaways", action: "delete", match: { episode_id: episode.id } },
    { table: "episode_takeaways", action: "insert", rows: [{ episode_id: episode.id, text: "t", position: 0 }] },
  ];
  assert.equal(await opsStayInPodcast(db, { ops: breakdown, podcastId: String(episode.podcastId) }), true);
  assert.equal(await opsStayInPodcast(db, { ops: breakdown.slice(1), podcastId: "00000000-0000-4000-8000-00000000feed" }), false);
});
