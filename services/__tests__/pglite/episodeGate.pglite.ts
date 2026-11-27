// The episode gate and live counts against real SQL: demo mode's PGlite database, built from the
// generated schema and the demo fixtures. `npm run test:pglite` (see nominationGate.pglite.ts for
// why not jest). Node's runner gives each file its own process, so the rows inserted below never
// reach another file's database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeComments, episodeRatings, episodeSaves, episodes as episodesTable, podcasts as podcastsTable } from "@/db/schema";
import { getEpisodeCounts, getEpisodeGate } from "@/services/episodes";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const episodes = FIXTURES.episodes as Row[];
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];

const episode = episodes[0];
const podcast = podcasts.find((p) => p.id === episode.podcast_id)!;
const otherPodcast = podcasts.find((p) => !episodes.some((e) => e.podcast_id === p.id))!;

// Every row the gate joins must actually be in PGlite: a fixture dropped on load would otherwise
// pass as a show without the episode.
test("the fixture rows the gate joins are loaded", async () => {
  const db = await getDemoDb();
  const [p] = await db.select({ id: podcastsTable.id }).from(podcastsTable).where(eq(podcastsTable.slug, podcast.slug as string));
  assert.equal(p?.id, podcast.id, "podcast row");
  const loaded = await db.select({ id: episodesTable.id }).from(episodesTable);
  assert.deepEqual(loaded.map((e) => e.id).sort(), episodes.map((e) => e.id).sort(), "every episode row");
});

test("finds the show and its episode by the slug pair, with the page's columns", async () => {
  const gate = (await getEpisodeGate(await getDemoDb(), { podcastSlug: podcast.slug as string, episodeSlug: episode.slug as string }))!;
  assert.deepEqual(Object.keys(gate.podcast).sort(), ["episode_auto_process", "feed_url", "id", "image_url", "last_episodes_synced_at", "name", "slug"]);
  assert.equal(gate.podcast.id, podcast.id);
  assert.equal(gate.podcast.name, podcast.name);
  assert.equal(gate.episode?.id, episode.id);
  assert.equal(gate.episode?.title, episode.title);
  assert.equal(gate.episode?.podcast_id, podcast.id);
  assert.equal(gate.episode?.transcript_status, episode.transcript_status);
  assert.equal(gate.episode?.ai_summary, episode.ai_summary);
  assert.equal(gate.episode?.campaign_guest_profile_id, episode.campaign_guest_profile_id);
});

test("a known show without that episode has no episode; an unknown show is null", async () => {
  const db = await getDemoDb();
  const noEpisode = await getEpisodeGate(db, { podcastSlug: podcast.slug as string, episodeSlug: "nope-000000" });
  assert.equal(noEpisode?.podcast.id, podcast.id);
  assert.equal(noEpisode?.episode, null);
  // The episode slug belongs to another show: not this one's.
  const elsewhere = await getEpisodeGate(db, { podcastSlug: otherPodcast.slug as string, episodeSlug: episode.slug as string });
  assert.equal(elsewhere?.episode, null);
  const unknown = await getEpisodeGate(db, { podcastSlug: "nope-000000", episodeSlug: episode.slug as string });
  assert.equal(unknown, null);
});

test("counts the saves by kind, the notes and the rating", async () => {
  const db = await getDemoDb();
  const id = episode.id as string;
  const [a, b, c] = profiles.map((p) => p.id as string);
  await db.insert(episodeSaves).values([
    { profileId: a, episodeId: id, kind: "favorite" },
    { profileId: b, episodeId: id, kind: "favorite" },
    { profileId: a, episodeId: id, kind: "watchlist" },
  ]);
  await db.insert(episodeComments).values([
    { profileId: a, episodeId: id, content: "First" },
    { profileId: b, episodeId: id, content: "Second" },
  ]);
  await db.insert(episodeRatings).values([
    { profileId: a, episodeId: id, stars: "4.5" },
    { profileId: b, episodeId: id, stars: "4" },
    { profileId: c, episodeId: id, stars: "3" },
  ]);
  // The inserted rows are the ones counted.
  assert.equal((await db.select().from(episodeSaves).where(eq(episodeSaves.episodeId, id))).length, 3);

  assert.deepEqual(await getEpisodeCounts(db, { episodeId: id }), { favorites: 2, watchlist: 1, notes: 2, rating: { average: 3.8, count: 3 } });
});

test("an episode nobody touched counts zero with no average", async () => {
  assert.deepEqual(await getEpisodeCounts(await getDemoDb(), { episodeId: "00000000-0000-0000-0000-000000000000" }), { favorites: 0, watchlist: 0, notes: 0, rating: { average: null, count: 0 } });
});
