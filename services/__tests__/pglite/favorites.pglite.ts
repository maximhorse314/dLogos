// The favorites core and its three variants against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { eq } from "drizzle-orm";
import { episodes, nominationSignatures, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  addNominationFavorite,
  addPodcastFavorite,
  addSpeakerFavorite,
  ensureNominationFavorite,
  getFavoritesStamp,
  getSpeakerFavorite,
  isNominationFavorite,
  isPodcastFavorite,
  listFavoritePodcasts,
  listFavoritePodcastsWithStats,
  listFavorites,
  listNominationFavorites,
  listSpeakerFavorites,
  PODCAST_FAVORITE,
  removeNominationFavorite,
  removePodcastFavorite,
  removeSpeakerFavorite,
} from "@/services/favorites";
import { getFavoriteEpisodesStamp, saveEpisode, unsaveEpisode } from "@/services/episodes";

const notFound = (e: unknown) => isAppError(e) && e.code === "not_found";

async function fixtures() {
  const db = await getDemoDb();
  const people = await db.select({ id: profiles.id, slug: profiles.slug, xHandle: profiles.xHandle, profileType: profiles.profileType }).from(profiles);
  const shows = await db.select({ id: podcasts.id, slug: podcasts.slug }).from(podcasts);
  const fan = people.find((p) => p.profileType === "user")!;
  const speakers = people.filter((p) => p.profileType === "reserved" && p.xHandle);
  assert.ok(fan && speakers.length >= 2 && shows.length >= 2, "a fan, two reserved speakers and two shows are loaded");
  return { db, fan, speakers, shows };
}

test("podcasts: add is idempotent, list newest first with the show, remove reports whether it was one", async () => {
  const { db, fan, shows } = await fixtures();
  const [a, b] = shows;
  assert.deepEqual(await addPodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), { isNew: true });
  assert.deepEqual(await addPodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), { isNew: false });
  await addPodcastFavorite(db, { profileId: fan.id, podcastId: b.id });
  assert.equal(await isPodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), true);

  const listed = await listFavoritePodcasts(db, { profileId: fan.id, limit: 10 });
  assert.ok(listed.length >= 2);
  assert.ok(listed.some((p) => p.id === a.id && p.slug === a.slug));
  const times = listed.map((p) => Date.parse(p.favorited_at));
  assert.deepEqual(times, [...times].sort((x, y) => y - x), "newest first");

  const page1 = await listFavorites(db, PODCAST_FAVORITE, { profileId: fan.id, limit: 1 });
  assert.equal(page1.rows.length, 1);
  assert.ok(page1.nextCursor);
  const page2 = await listFavorites(db, PODCAST_FAVORITE, { profileId: fan.id, limit: 10, cursor: page1.nextCursor });
  assert.ok(!page2.rows.some((r) => r.id === page1.rows[0].id), "the cursor continues after the first page");

  assert.deepEqual(await removePodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), { removed: true });
  assert.deepEqual(await removePodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), { removed: false });
  assert.equal(await isPodcastFavorite(db, { profileId: fan.id, podcastId: a.id }), false);
  await assert.rejects(addPodcastFavorite(db, { profileId: fan.id, podcastId: "00000000-0000-4000-8000-00000000f00d" }), notFound);
});

test("podcasts with stats: the show's live numbers match its signatures", async () => {
  const { db, fan } = await fixtures();
  const [busy] = await db.select({ podcastId: nominationSignatures.podcastId }).from(nominationSignatures).limit(1);
  assert.ok(busy, "a demo signature is loaded");
  await addPodcastFavorite(db, { profileId: fan.id, podcastId: busy.podcastId });
  const [withStats] = (await listFavoritePodcastsWithStats(db, { profileId: fan.id, limit: 10 })).filter((p) => p.id === busy.podcastId);
  assert.ok(withStats);
  assert.ok(withStats.votesCount >= 1 && withStats.nomineesCount >= 1);
  assert.ok(withStats.topNominees.length >= 1 && withStats.topNominees.length <= 3);
});

test("speakers: by slug or handle, the speaker attached, an unknown one is not_found", async () => {
  const { db, fan, speakers } = await fixtures();
  const [s1, s2] = speakers;
  const added = await addSpeakerFavorite(db, { profileId: fan.id, identifier: s1.slug, comment: "great" });
  assert.equal(added.isNew, true);
  assert.equal(added.favorite.speaker_profile_id, s1.id);
  assert.equal(added.favorite.x_handle, s1.xHandle);
  assert.equal((await addSpeakerFavorite(db, { profileId: fan.id, identifier: String(s1.xHandle) })).isNew, false);
  await addSpeakerFavorite(db, { profileId: fan.id, identifier: String(s2.xHandle).replace(/^@/, "") });

  const one = await getSpeakerFavorite(db, { profileId: fan.id, identifier: s1.slug });
  assert.equal(one?.speaker?.slug, s1.slug);
  assert.equal(await getSpeakerFavorite(db, { profileId: fan.id, identifier: "no-such-person-000000" }), null);

  const list = await listSpeakerFavorites(db, { profileId: fan.id, limit: 10 });
  assert.deepEqual(new Set(list.map((f) => f.speaker?.id)), new Set([s1.id, s2.id]));

  assert.equal((await removeSpeakerFavorite(db, { profileId: fan.id, identifier: s1.slug })).removed, true);
  assert.equal((await removeSpeakerFavorite(db, { profileId: fan.id, identifier: s1.slug })).removed, false);
  await assert.rejects(addSpeakerFavorite(db, { profileId: fan.id, identifier: "no-such-person-000000" }), notFound);
});

test("nominations: star by nominee slug, the vote's ensure races it safely, list with show and nominee", async () => {
  const { db, fan, speakers, shows } = await fixtures();
  const [show] = shows;
  const [nominee] = speakers;
  await removeNominationFavorite(db, { profileId: fan.id, podcastId: show.id, identifier: nominee.slug }); // a fixture star, if any
  assert.equal((await addNominationFavorite(db, { profileId: fan.id, podcastId: show.id, identifier: nominee.slug })).isNew, true);
  assert.deepEqual(await ensureNominationFavorite(db, { profileId: fan.id, podcastId: show.id, nomineeProfileId: nominee.id }), { isNew: false });
  assert.equal(await isNominationFavorite(db, { profileId: fan.id, podcastId: show.id, nomineeProfileId: nominee.id }), true);

  const [listed] = (await listNominationFavorites(db, { profileId: fan.id, limit: 10 })).filter((f) => f.podcast_id === show.id && f.nominee_profile_id === nominee.id);
  assert.equal(listed.podcast?.slug, show.slug);
  assert.equal(listed.nominee?.slug, nominee.slug);

  assert.deepEqual(await removeNominationFavorite(db, { profileId: fan.id, podcastId: show.id, identifier: String(nominee.xHandle) }), { removed: true });
  await assert.rejects(addNominationFavorite(db, { profileId: fan.id, podcastId: show.id, identifier: "no-such-person-000000" }), notFound);
});

test("stamps: any add or remove changes them, and they return when the favourites do", async () => {
  const { db, shows } = await fixtures();
  const [fan] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.profileType, "user")).offset(1).limit(1);
  assert.ok(fan, "a second fan is loaded");
  const [ep] = await db.select({ id: episodes.id }).from(episodes).limit(1);
  assert.ok(ep, "an episode is loaded");
  const stamp = async () => `${await getFavoritesStamp(db, { profileId: fan.id })}|${await getFavoriteEpisodesStamp(db, { profileId: fan.id })}`;

  const before = await stamp();
  await addPodcastFavorite(db, { profileId: fan.id, podcastId: shows[1].id });
  const added = await stamp();
  assert.notEqual(added, before, "an add changes it");
  assert.equal(await stamp(), added, "it is stable while nothing changes");
  await removePodcastFavorite(db, { profileId: fan.id, podcastId: shows[1].id });
  assert.equal(await stamp(), before, "removing what was added restores it");

  await saveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "watchlist" });
  assert.equal(await stamp(), before, "a listen-later save is not a favourite");
  await saveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "favorite" });
  const hearted = await stamp();
  assert.notEqual(hearted, before, "a heart changes it");
  await unsaveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "favorite" });
  await unsaveEpisode(db, { episodeId: ep.id, profileId: fan.id, kind: "watchlist" });
  assert.equal(await stamp(), before);
});
