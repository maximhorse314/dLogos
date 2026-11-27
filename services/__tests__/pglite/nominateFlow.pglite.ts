// The nominate flow's Drizzle reads against real SQL (PGlite, demo fixtures): catalysts, share
// cards and favourites. The vote, the comment, a fan's own signature and the supporters row are
// `services/votes` (votes.pglite.ts). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { customShareTemplates, nominationCatalysts, nominationSignatures, podcastFavorites, profiles, speakerFavorites } from "@/db/schema";
import { listNominationShareCards } from "@/services/nominations";
import { listCatalysts } from "@/services/catalysts";
import { listFavoriteSlugs } from "@/services/favorites";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const people = FIXTURES.profiles as Row[];
const shows = FIXTURES.podcasts as Row[];

// The pair with the most signatures, public and private, among those with no fixture catalysts
// (the catalysts test writes its own list).
const withCatalysts = new Set((FIXTURES.nomination_catalysts as Row[]).map((c) => `${c.podcast_id}:${c.nominee_profile_id}`));
const byPair = new Map<string, Row[]>();
for (const s of signatures) {
  const key = `${s.podcast_id}:${s.nominee_profile_id}`;
  if (withCatalysts.has(key)) continue;
  byPair.set(key, [...(byPair.get(key) ?? []), s]);
}
const [pairRows] = Array.from(byPair.values()).sort((a, b) => b.length - a.length);
const subject = { podcastId: String(pairRows[0].podcast_id), nomineeProfileId: String(pairRows[0].nominee_profile_id) };
const fan = people.find((p) => p.profile_type === "user") ?? people[0];

test("every signature of the pair is loaded", async () => {
  const db = await getDemoDb();
  const loaded = await db
    .select({ id: nominationSignatures.id })
    .from(nominationSignatures)
    .where(and(eq(nominationSignatures.podcastId, subject.podcastId), eq(nominationSignatures.nomineeProfileId, subject.nomineeProfileId)));
  assert.equal(loaded.length, pairRows.length);
});

test("catalysts in the route's order, with the linked profile", async () => {
  const db = await getDemoDb();
  const catalystPerson = people.find((p) => p.x_handle && p.id !== subject.nomineeProfileId)!;
  await db.insert(nominationCatalysts).values([
    { podcastId: subject.podcastId, nomineeProfileId: subject.nomineeProfileId, name: "Second", displayOrder: 2 },
    { podcastId: subject.podcastId, nomineeProfileId: subject.nomineeProfileId, name: "Linked", displayOrder: 5, supported: true, catalystProfileId: String(catalystPerson.id) },
    { podcastId: subject.podcastId, nomineeProfileId: subject.nomineeProfileId, name: "First", displayOrder: 1 },
  ]);
  const [loaded] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, String(catalystPerson.id)));
  assert.ok(loaded, "the catalyst's profile is loaded");
  const { catalysts: result } = await listCatalysts(db, subject);
  const names = result.map((c) => c.name);
  assert.deepEqual(names.slice(0, 3), ["Linked", "First", "Second"]);
  assert.equal(result[0].profile?.id, catalystPerson.id);
  assert.equal(result[1].profile, null);
});

test("share cards: the nomination's own, by slot", async () => {
  const db = await getDemoDb();
  await db.insert(customShareTemplates).values([
    { entityType: "nomination", podcastId: subject.podcastId, profileId: subject.nomineeProfileId, slot: 2, imageUrl: "https://example.com/b.png" },
    { entityType: "nomination", podcastId: subject.podcastId, profileId: subject.nomineeProfileId, slot: 1, imageUrl: "https://example.com/a.png", carouselPosition: 1 },
    { entityType: "podcast", podcastId: subject.podcastId, slot: 1, imageUrl: "https://example.com/show.png" },
  ]);
  const result = await listNominationShareCards(db, subject);
  assert.deepEqual(result, [
    { slot: 1, imageUrl: "https://example.com/a.png", heroOrder: 1 },
    { slot: 2, imageUrl: "https://example.com/b.png", heroOrder: null },
  ]);
});

test("favourites as slugs, newest first", async () => {
  const db = await getDemoDb();
  const [speakerA, speakerB] = people.filter((p) => p.profile_type === "reserved" && p.slug).slice(0, 2);
  const [showA] = shows;
  await db.insert(speakerFavorites).values([
    { profileId: String(fan.id), speakerProfileId: String(speakerA.id), createdAt: "2026-01-01T00:00:00Z" },
    { profileId: String(fan.id), speakerProfileId: String(speakerB.id), createdAt: "2026-02-01T00:00:00Z" },
  ]);
  await db.insert(podcastFavorites).values({ profileId: String(fan.id), podcastId: String(showA.id) });
  const result = await listFavoriteSlugs(db, { profileId: String(fan.id), limit: 10 });
  assert.deepEqual(result.speakers, [speakerB.slug, speakerA.slug]);
  assert.deepEqual(result.shows, [showA.slug]);
});
