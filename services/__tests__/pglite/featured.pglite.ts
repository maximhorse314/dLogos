// The footer strip's pinned nominations against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { exploreFeaturedNominations, podcasts as podcastsTable, profiles as profilesTable, nominationSignatures } from "@/db/schema";
import { listFeaturedNominations } from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profiles = FIXTURES.profiles as Row[];

const bare = (h: unknown) => String(h ?? "").replace(/^@/, "").toLowerCase();
// A pair whose nominee is a reserved or KOL profile with a handle, so the pin names them.
const pinned = signatures.find((s) => {
  const p = profiles.find((x) => x.id === s.nominee_profile_id);
  return p && p.x_handle && (p.profile_type === "reserved" || p.node_type === "kol") && s.x_handle;
})!;
const nominee = profiles.find((p) => p.id === pinned.nominee_profile_id)!;

test("the rows the pins join are loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: podcastsTable.id }).from(podcastsTable)).length, (FIXTURES.podcasts as Row[]).length);
  assert.equal((await db.select({ id: profilesTable.id }).from(profilesTable)).length, profiles.length);
  assert.equal((await db.select({ id: nominationSignatures.id }).from(nominationSignatures)).length, signatures.length);
});

test("pins come back in position order with the show, the nominee and the count", async () => {
  const db = await getDemoDb();
  await db.insert(exploreFeaturedNominations).values([
    { position: 2, podcastId: String(pinned.podcast_id), xHandle: `@${bare(nominee.x_handle)}` },
    { position: 1, podcastId: String(pinned.podcast_id), xHandle: "nobody-pinned" },
  ]);
  const result = await listFeaturedNominations(db);
  const [first, second] = result;
  assert.deepEqual([first.position, second.position], [1, 2]);
  assert.equal(first.nominee, null);
  assert.equal(first.votes, 0);
  assert.equal(second.podcast.id, pinned.podcast_id);
  assert.equal(second.nominee?.slug, nominee.slug);
  const expected = signatures.filter((s) => s.podcast_id === pinned.podcast_id && bare(s.x_handle) === bare(nominee.x_handle)).length;
  assert.equal(second.votes, expected);
  assert.ok(expected > 0);
});
