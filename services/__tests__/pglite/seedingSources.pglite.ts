// What ops-runner's seeding reads from the app's seeding service, against real SQL (PGlite, demo
// schema): the per-page "already seeded?" checks (missing.ts), the rows a prompt is hydrated from
// (hydration.ts) and the similar-podcast candidates (listCandidatePodcasts).
// `npm run test:pglite`; each file runs in its own process, so the rows below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { episodes, nominationCatalysts, nominationUpdates, podcastEmbeddedMedia, podcastNominationMetadata, podcasts, profiles, topics } from "@/db/schema";
import {
  getSeedPodcast,
  getSeedProfile,
  listCandidatePodcasts,
  listSeedEpisodes,
  missingNominationSections,
  missingPodcastSections,
  missingSpeakerSections,
  NOMINATION_SECTION_IDS,
  PODCAST_SECTION_IDS,
  SPEAKER_SECTION_IDS,
} from "@/services/seeding";

const SHOW = "00000000-0000-4000-9600-000000000001";
const OTHER = "00000000-0000-4000-9600-000000000002";
const GUEST = "00000000-0000-4000-9600-000000000003";
// Array columns are written explicitly: the generated PGlite schema renders Postgres's `'{}'` default
// as `'{""}'` (one empty string), which every "has tags?" check would read as tagged.

async function seed() {
  const db = await getDemoDb();
  await db
    .insert(podcasts)
    .values([
      { id: SHOW, name: "Seed Show", slug: "seed-show-ss0001", categories: ["ai"], tags: [], piPopularityScore: 5, isDead: false },
      { id: OTHER, name: "Other Show", slug: "other-show-ss0002", categories: ["ai"], tags: [], piPopularityScore: 9, isDead: false, description: "Another." },
    ])
    .onConflictDoNothing();
  await db.insert(profiles).values({ id: GUEST, slug: "guest-ss0003", firstName: "Gia", lastName: "Seed", profileType: "reserved", bio: null, socialLinks: [], categories: [], tags: [] }).onConflictDoNothing();
  return db;
}

test("an empty page is missing every section; each section's data clears it", async () => {
  const db = await seed();
  const pair = { podcastId: SHOW, profileId: GUEST };
  assert.deepEqual(await missingNominationSections(db, pair), [...NOMINATION_SECTION_IDS]);
  assert.deepEqual(await missingSpeakerSections(db, { profileId: GUEST }), [...SPEAKER_SECTION_IDS]);
  // No episodes: episode taxonomy is not missing (nothing to classify).
  assert.deepEqual(await missingPodcastSections(db, { podcastId: SHOW }), PODCAST_SECTION_IDS.filter((id) => id !== "episode_taxonomy"));

  await db.insert(podcastNominationMetadata).values({ podcastId: SHOW, nomineeProfileId: GUEST, xHandle: null, whyThisMatters: "  ", tags: ["ai"] });
  await db.insert(topics).values({ podcastId: SHOW, speakerProfileId: GUEST, content: "A topic", type: "statement" } as never);
  await db.insert(nominationUpdates).values({ podcastId: SHOW, nomineeProfileId: GUEST, title: "An update" } as never);
  await db.insert(nominationCatalysts).values({ podcastId: SHOW, nomineeProfileId: GUEST, name: "A catalyst" });
  await db.insert(podcastEmbeddedMedia).values({ podcastId: SHOW, nomineeProfileId: GUEST, showOnNomination: true, url: "https://example.com/m" } as never);
  // A whitespace-only why-this-matters is still missing.
  assert.deepEqual(await missingNominationSections(db, pair), ["why_this_matters"]);
});

test("speaker and podcast checks: taxonomy needs categories AND tags; episode taxonomy needs a classified episode", async () => {
  const db = await seed();
  const speaker = await missingSpeakerSections(db, { profileId: GUEST });
  assert.ok(speaker.includes("speaker_categories"));

  const before = await missingPodcastSections(db, { podcastId: OTHER });
  assert.equal(before.includes("description"), false);
  assert.ok(before.includes("categories"), "categories without tags is not enough");
  assert.equal(before.includes("episode_taxonomy"), false, "no episodes, nothing to classify");

  await db.insert(episodes).values({ podcastId: OTHER, guid: "ss-1", title: "One", categories: [] } as never);
  assert.ok((await missingPodcastSections(db, { podcastId: OTHER })).includes("episode_taxonomy"));
  await db.insert(episodes).values({ podcastId: OTHER, guid: "ss-2", title: "Two", categories: ["ai"] } as never);
  assert.equal((await missingPodcastSections(db, { podcastId: OTHER })).includes("episode_taxonomy"), false);
});

test("hydration rows and the similar-podcast candidates", async () => {
  const db = await seed();
  assert.equal((await getSeedPodcast(db, { podcastId: SHOW }))?.name, "Seed Show");
  assert.equal(await getSeedPodcast(db, { podcastId: "00000000-0000-4000-9600-0000000000ff" }), null);
  const guest = await getSeedProfile(db, { profileId: GUEST });
  assert.equal(guest?.first_name, "Gia");
  assert.deepEqual(guest?.social_links, []);
  assert.deepEqual(await listSeedEpisodes(db, { podcastId: SHOW, limit: 6 }), []);

  const candidates = await listCandidatePodcasts(db, { podcastId: SHOW, categories: ["ai"], min: 1, max: 5 });
  assert.equal(candidates[0]?.slug, "other-show-ss0002");
  assert.equal(candidates.some((c) => c.slug === "seed-show-ss0001"), false, "never the podcast itself");
});
