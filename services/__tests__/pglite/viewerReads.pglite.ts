// The profile and shell viewer reads moved off supabase-js (revision 6, slice B) against real SQL:
// demo mode's PGlite database. `npm run test:pglite`. Each test inserts its own rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { episodeComments, episodeRatings, episodeSaves, episodes, nominationSignatures, podcasts, profiles, speakerFavorites, topicVotes, topics } from "@/db/schema";
import { getProfileEpisodeActivity, listFavoriteEpisodes, listWatchlist } from "@/services/episodes";
import { isSpeakerFavorite } from "@/services/favorites";
import { getViewerAccount } from "@/services/profiles";
import { listShapedPodcasts } from "@/services/topics";
import { listVotedPodcasts } from "@/services/votes";

let seq = 0;
const tag = () => `rv6b-${process.pid}-${++seq}`;

async function show() {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id, slug: podcasts.slug });
  return row;
}

async function person(over: Partial<typeof profiles.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db
    .insert(profiles)
    .values({ slug, email: `${slug}@test.invalid`, firstName: "Ada", lastName: "Test", ...over })
    .returning({ id: profiles.id, slug: profiles.slug, email: profiles.email });
  return row;
}

async function episode(podcastId: string) {
  const db = await getDemoDb();
  const slug = tag();
  const [row] = await db.insert(episodes).values({ podcastId, guid: `guid-${slug}`, slug, title: `Episode ${slug}` }).returning({ id: episodes.id, slug: episodes.slug });
  return row;
}

test("getViewerAccount: the chrome's columns, wallet included; null for a gone profile", async () => {
  const db = await getDemoDb();
  const me = await person({ walletAddress: "0xabc" });
  const account = await getViewerAccount(db, { profileId: me.id });
  assert.equal(account?.id, me.id);
  assert.equal(account?.first_name, "Ada");
  assert.equal(account?.slug, me.slug);
  assert.equal(account?.wallet_address, "0xabc");
  assert.equal(await getViewerAccount(db, { profileId: "00000000-0000-4000-8000-00000000dead" }), null);
});

test("saved episodes: favourites and the watchlist are one core, by kind, newest first", async () => {
  const db = await getDemoDb();
  const me = await person();
  const pod = await show();
  const [a, b, c] = [await episode(pod.id), await episode(pod.id), await episode(pod.id)];
  await db.insert(episodeSaves).values([
    { profileId: me.id, episodeId: a.id, kind: "favorite", createdAt: "2026-10-01T00:00:00Z" },
    { profileId: me.id, episodeId: b.id, kind: "favorite", createdAt: "2026-10-02T00:00:00Z" },
    { profileId: me.id, episodeId: c.id, kind: "watchlist", createdAt: "2026-10-03T00:00:00Z" },
  ]);
  const favorites = await listFavoriteEpisodes(db, { profileId: me.id, limit: 12 });
  assert.deepEqual(favorites.map((f) => f.episode.id), [b.id, a.id]);
  assert.equal(favorites[0].episode.podcast?.slug, pod.slug);
  assert.deepEqual((await listFavoriteEpisodes(db, { profileId: me.id, limit: 1 })).map((f) => f.episode.id), [b.id], "limit");
  assert.deepEqual((await listWatchlist(db, { profileId: me.id })).items.map((f) => f.episode.id), [c.id]);
});

test("getProfileEpisodeActivity: hearted episodes, ratings (stars as numbers) and comments, newest first", async () => {
  const db = await getDemoDb();
  const me = await person();
  const pod = await show();
  const [a, b] = [await episode(pod.id), await episode(pod.id)];
  await db.insert(episodeSaves).values({ profileId: me.id, episodeId: a.id, kind: "favorite" });
  await db.insert(episodeRatings).values([
    { profileId: me.id, episodeId: a.id, stars: "4.5", review: "Good", createdAt: "2026-10-01T00:00:00Z" },
    { profileId: me.id, episodeId: b.id, stars: "3.0", createdAt: "2026-10-02T00:00:00Z" },
  ]);
  await db.insert(episodeComments).values({ profileId: me.id, episodeId: b.id, content: "At this moment", timestampMs: 61_000 });

  const activity = await getProfileEpisodeActivity(db, { profileId: me.id, limit: 12 });
  assert.deepEqual(activity.favorites.map((f) => f.episode.id), [a.id]);
  assert.deepEqual(activity.ratings.map((r) => [r.episode.id, r.stars, r.review]), [[b.id, 3, null], [a.id, 4.5, "Good"]]);
  assert.equal(activity.ratings[0].episode.podcast.slug, pod.slug);
  assert.deepEqual(activity.notes.map((n) => [n.episode.id, n.content, n.timestamp_ms]), [[b.id, "At this moment", 61_000]]);
  assert.equal(activity.notes[0].episode.podcast.name, `Show ${pod.slug}`);
});

test("isSpeakerFavorite: by the speaker's profile id, only the fan's own row", async () => {
  const db = await getDemoDb();
  const [fan, other, speaker] = [await person(), await person(), await person()];
  await db.insert(speakerFavorites).values({ profileId: fan.id, speakerProfileId: speaker.id });
  assert.equal(await isSpeakerFavorite(db, { profileId: fan.id, speakerProfileId: speaker.id }), true);
  assert.equal(await isSpeakerFavorite(db, { profileId: other.id, speakerProfileId: speaker.id }), false);
});

test("listVotedPodcasts: the viewer's shows for a person, by profile or by address, private included", async () => {
  const db = await getDemoDb();
  const [fan, speaker] = [await person(), await person()];
  const [p1, p2, p3] = [await show(), await show(), await show()];
  const vote = (podcastId: string, email: string, over: Partial<typeof nominationSignatures.$inferInsert> = {}) => ({
    podcastId,
    nomineeProfileId: speaker.id,
    firstName: "V",
    lastName: "Oter",
    email,
    inviteCode: tag().slice(-8),
    ...over,
  });
  await db.insert(nominationSignatures).values([
    vote(p1.id, fan.email ?? "fan@test.invalid", { signerId: fan.id, isPublic: false }),
    vote(p2.id, "before-sign-in@test.invalid"),
    vote(p3.id, "someone-else@test.invalid"),
  ]);
  const byProfile = await listVotedPodcasts(db, { viewer: { profileId: fan.id, email: null }, nomineeProfileId: speaker.id });
  assert.deepEqual(byProfile, [p1.id]);
  const both = await listVotedPodcasts(db, { viewer: { profileId: fan.id, email: "Before-Sign-In@test.invalid" }, nomineeProfileId: speaker.id });
  assert.deepEqual([...both].sort(), [p1.id, p2.id].sort());
  assert.deepEqual(await listVotedPodcasts(db, { viewer: { profileId: null, email: null }, nomineeProfileId: speaker.id }), []);
});

test("listShapedPodcasts: shows where the fan created or upvoted a topic about the speaker's handle (any case)", async () => {
  const db = await getDemoDb();
  const [fan, author] = [await person(), await person()];
  const [p1, p2, p3] = [await show(), await show(), await show()];
  const handle = `@${tag().replace(/-/g, "_")}`;
  await db.insert(topics).values({ type: "statement", title: "Mine", podcastId: p1.id, speakerXHandle: handle, creatorId: fan.id });
  const [theirs] = await db
    .insert(topics)
    .values({ type: "question", title: "Theirs", podcastId: p2.id, speakerXHandle: handle, creatorId: author.id })
    .returning({ id: topics.id });
  await db.insert(topicVotes).values({ topicId: theirs.id, voterId: fan.id });
  await db.insert(topics).values({ type: "statement", title: "Other speaker", podcastId: p3.id, speakerXHandle: "@someone_else", creatorId: fan.id });

  const shaped = await listShapedPodcasts(db, { profileId: fan.id, speakerXHandle: handle.toUpperCase(), podcastIds: [p1.id, p2.id, p3.id] });
  assert.deepEqual([...shaped].sort(), [p1.id, p2.id].sort());
  assert.deepEqual(await listShapedPodcasts(db, { profileId: fan.id, speakerXHandle: handle, podcastIds: [p2.id] }), [p2.id], "only the shows asked");
  assert.deepEqual(await listShapedPodcasts(db, { profileId: fan.id, speakerXHandle: handle, podcastIds: [] }), []);
});
