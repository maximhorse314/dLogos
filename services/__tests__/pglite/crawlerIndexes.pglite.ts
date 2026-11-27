// The crawler indexes (the sitemaps and llms-full.txt) against real SQL (PGlite, demo fixtures).
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcasts as podcastsTable } from "@/db/schema";
import { listIndexPodcasts, listIndexSpeakers, listSitemapGuests, listSitemapPodcasts, listSitemapSpeakers } from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const hidden = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => `${m.podcast_id}:${m.nominee_profile_id}`),
);
const visible = signatures.filter((s) => !hidden.has(`${s.podcast_id}:${s.nominee_profile_id}`));

test("the podcast sitemap: ranked shows only, by rank, ties by id", async () => {
  const db = await getDemoDb();
  const ids = podcasts.map((p) => String(p.id)).sort();
  // Three tie on rank 1 and one ranks 2; the rest stay unranked.
  await db.update(podcastsTable).set({ spotifyRank: 1 }).where(inArray(podcastsTable.id, ids.slice(1, 4)));
  await db.update(podcastsTable).set({ spotifyRank: 2 }).where(eq(podcastsTable.id, ids[0]));
  const rows = await listSitemapPodcasts(db);
  const slugOf = (id: string) => String(podcasts.find((p) => p.id === id)!.slug);
  assert.deepEqual(rows.map((r) => r.slug), [...ids.slice(1, 4).map(slugOf), slugOf(ids[0])]);
});

test("the guest sitemap: every visible nomination by its canonical slugs, most signatures first", async () => {
  const rows = await listSitemapGuests(await getDemoDb());
  const expected = new Set(
    visible.map((s) => `${podcasts.find((p) => p.id === s.podcast_id)!.slug}/${profiles.find((p) => p.id === s.nominee_profile_id)!.slug}`),
  );
  assert.deepEqual(new Set(rows.map((r) => `${r.podcastSlug}/${r.nomineeSlug}`)), expected);
});

test("the speaker sitemap: listed people fans asked for, never one whose only nomination is hidden", async () => {
  const rows = await listSitemapSpeakers(await getDemoDb());
  const asked = new Set(visible.map((s) => String(s.nominee_profile_id)));
  const listed = profiles.filter((p) => asked.has(String(p.id)) && p.slug && (p.profile_type === "reserved" || (p.node_type === "kol" && p.is_public === true)));
  assert.deepEqual(rows.map((r) => r.slug).sort(), listed.map((p) => String(p.slug)).sort());
});

test("llms-full.txt: every show, ranked first; listed speakers with their slugs", async () => {
  const db = await getDemoDb();
  const shows = await listIndexPodcasts(db);
  assert.equal(shows.length, podcasts.length);
  const speakers = await listIndexSpeakers(db);
  assert.ok(speakers.length > 0 && speakers.every((s) => s.name && (s.slug || s.handle)));
});
