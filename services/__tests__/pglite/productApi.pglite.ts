// The product API's reads against real SQL (PGlite, demo fixtures): a pair's snapshot, its seeding
// checklist, and the seeding tracker's page list (the `get_admin_seeding_overview` port, run as SQL).
// `npm run test:pglite`. Demo mode on: the pledge total is the pledge engine's Supabase read, which
// must answer from the demo store, never a real project.
process.env.DEMO_MODE = "1";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, isNotNull, isNull, notExists, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import {
  customShareTemplates,
  episodes,
  nominationCatalysts,
  nominationSponsors,
  nominationUpdates,
  podcastEmbeddedMedia,
  podcastNominationMetadata,
  podcasts,
  profiles,
  topicComments,
  topics,
} from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { nominationSeedingStatus, nominationSnapshot } from "@/services/admin/product";
import { seedingOverview, type SeedingOverviewRow } from "@/services/seeding";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const first = signatures.find((s) => typeof s.x_handle === "string" && s.x_handle) as Row;
const podcastId = String(first.podcast_id);
const profileId = String(first.nominee_profile_id);

async function pairNames() {
  const db = await getDemoDb();
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  const [person] = await db.select({ xHandle: profiles.xHandle, slug: profiles.slug }).from(profiles).where(eq(profiles.id, profileId));
  return { db, slug: show.slug, handle: person.xHandle!, personSlug: person.slug };
}

test("snapshot: the pair's totals keyed by profile id, the canonical page URL on the profile slug", async () => {
  const { db, slug, handle, personSlug } = await pairNames();
  const snap = await nominationSnapshot(db, { slug, handle: handle.toUpperCase().replace("@", ""), origin: "https://dlogos.xyz/" });
  assert.equal(snap.podcast.id, podcastId);
  assert.equal(snap.nominee.source, "profile");
  assert.equal(snap.stats.vote_count, signatures.filter((s) => s.podcast_id === podcastId && s.nominee_profile_id === profileId).length);
  assert.equal(snap.page_url, `https://dlogos.xyz/podcasts/${slug}/guests/${personSlug}`);
  await assert.rejects(nominationSnapshot(db, { slug: "no-such-show", handle, origin: "x" }), (e) => isAppError(e) && e.code === "not_found");
});

test("seeding status: every nomination section", async () => {
  const { db, slug, handle } = await pairNames();
  const status = await nominationSeedingStatus(db, { slug, handle });
  assert.ok(status.sections.length > 0);
});

test("seeding overview: the SQL runs, filters, sorts and counts", async () => {
  const db = await getDemoDb();
  const all = await seedingOverview(db, { type: "all", search: null, limit: 100, offset: 0, sort: "recency_desc" });
  assert.equal(all.total >= all.rows.length, true);
  for (const r of all.rows) {
    assert.ok(r.sections_seeded > 0 && r.last_seeded_at);
    assert.equal(Object.values(r.section_flags).filter(Boolean).length, r.sections_seeded);
  }
  const times = all.rows.map((r) => Date.parse(r.last_seeded_at!));
  assert.deepEqual(times, [...times].sort((a, b) => b - a));
  const podcastsOnly = await seedingOverview(db, { type: "podcast", search: null, limit: 5, offset: 0, sort: "seeded_desc" });
  assert.ok(podcastsOnly.rows.every((r) => r.page_type === "podcast") && podcastsOnly.rows.length <= 5);
  const none = await seedingOverview(db, { type: "all", search: "zzz-no-such-page-zzz", limit: 10, offset: 0, sort: "recency_desc" });
  assert.deepEqual(none, { rows: [], total: 0 });
});

/**
 * The tracker's cases, over extra rows that exercise every section: a podcast's clip, deep dive, AI
 * topic, classified and featured episode; a nomination's why it matters and tags, topics, comments,
 * what people are saying, update, catalyst, sponsor and custom card, all keyed by the nominee's
 * profile id (never a handle); the same person's speaker media.
 */
test("seeding overview: pages keyed by profile id and linked by slug; every flag, sort, filter and page", async () => {
  const db = await getDemoDb();
  const at = (day: number) => `2026-09-${String(day).padStart(2, "0")}T12:00:00.000Z`;
  const [creator] = await db.select({ id: profiles.id }).from(profiles).limit(1);
  // A nominee with no metadata row on this show (one row per show and nominee).
  const [nominee] = await db
    .select({ id: profiles.id, slug: profiles.slug })
    .from(profiles)
    .where(notExists(db.select({ one: sql`1` }).from(podcastNominationMetadata).where(and(eq(podcastNominationMetadata.podcastId, podcastId), eq(podcastNominationMetadata.nomineeProfileId, profiles.id)))))
    .limit(1);
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  await db.insert(podcastEmbeddedMedia).values([
    { podcastId, assetUrl: "https://x.com/a/status/1", showOnPodcast: true, assetType: "media", createdAt: at(1) },
    { podcastId, assetUrl: "https://example.com/deep", showOnPodcast: true, assetType: "link", createdAt: at(2) },
    { podcastId, nomineeProfileId: nominee.id, assetUrl: "https://x.com/a/status/2", showOnNomination: true, createdAt: at(3) },
    { nomineeProfileId: nominee.id, assetUrl: "https://x.com/a/status/3", showOnSpeaker: true, createdAt: at(4) },
  ]);
  const made = await db
    .insert(topics)
    .values([
      { podcastId, title: "A show-level question", type: "question", source: "ai", creatorId: creator.id, createdAt: at(5) },
      { podcastId, speakerProfileId: nominee.id, title: "Ask the guest", type: "question", creatorId: creator.id, createdAt: at(6) },
      { podcastId, speakerProfileId: nominee.id, title: "What People Are Saying", type: "statement", creatorId: creator.id, createdAt: at(7) },
    ])
    .returning({ id: topics.id });
  await db.insert(topicComments).values(made.slice(1).map((t, i) => ({ topicId: t.id, authorId: creator.id, content: "a comment", createdAt: at(8 + i) })));
  await db.insert(podcastNominationMetadata).values({ podcastId, nomineeProfileId: nominee.id, whyThisMatters: "Because.", tags: ["ai"], updatedAt: at(10) });
  await db.insert(nominationUpdates).values({ podcastId, nomineeProfileId: nominee.id, content: "news", createdAt: at(11) });
  await db.insert(nominationCatalysts).values({ podcastId, nomineeProfileId: nominee.id, name: "A catalyst", createdAt: at(12) });
  await db.insert(nominationSponsors).values({ podcastId, nomineeProfileId: nominee.id, xHandle: "parityguest", name: "A sponsor", createdAt: at(13) });
  await db.insert(customShareTemplates).values({ entityType: "nomination", podcastId, profileId: nominee.id, slot: 1, imageUrl: "https://example.com/c.png", createdAt: at(14) });
  await db.update(episodes).set({ categories: ["ai"], isFeaturedOnPod: true, updatedAt: at(15) }).where(eq(episodes.podcastId, podcastId));

  const all = await seedingOverview(db, { type: "all", search: null, limit: 100, offset: 0, sort: "recency_desc" });
  const guest = all.rows.find((r) => r.page_type === "nomination" && r.href === `/podcasts/${show.slug}/guests/${nominee.slug}`);
  assert.ok(guest, "the nominee's page, linked by the show's and the nominee's slugs");
  assert.equal(guest.sections_seeded, 9);
  assert.equal(guest.sections_total, 9);
  assert.ok(Object.values(guest.section_flags).every(Boolean));
  assert.equal(guest.last_seeded_at, at(14));
  const speaker = all.rows.find((r) => r.page_type === "speaker" && r.page_id === nominee.id);
  assert.equal(speaker?.href, `/profiles/${nominee.slug}`);
  assert.equal(speaker?.section_flags.embedded_media, true);
  const podcast = all.rows.find((r) => r.page_type === "podcast" && r.page_id === podcastId);
  if (podcast) {
    for (const key of ["clips", "deep_dives", "topics_questions", "episode_taxonomy", "featured_episode"]) assert.equal(podcast.section_flags[key], true, key);
    assert.ok(podcast.nominations_count! > 1);
  }

  for (const r of all.rows) {
    assert.ok(r.sections_seeded > 0 && r.last_seeded_at);
    assert.equal(Object.values(r.section_flags).filter(Boolean).length, r.sections_seeded);
    assert.ok(!r.href.includes("@"), `no handle in ${r.href}`);
  }
  const times = (rows: SeedingOverviewRow[]) => rows.map((r) => Date.parse(r.last_seeded_at!));
  assert.deepEqual(times(all.rows), [...times(all.rows)].sort((a, b) => b - a));
  const oldest = await seedingOverview(db, { type: "all", search: null, limit: 100, offset: 0, sort: "recency_asc" });
  assert.deepEqual(times(oldest.rows), [...times(oldest.rows)].sort((a, b) => a - b));
  const most = await seedingOverview(db, { type: "all", search: null, limit: 100, offset: 0, sort: "seeded_desc" });
  assert.deepEqual(most.rows.map((r) => r.sections_seeded), [...most.rows.map((r) => r.sections_seeded)].sort((a, b) => b - a));

  for (const type of ["podcast", "nomination", "speaker"] as const) {
    const only = await seedingOverview(db, { type, search: null, limit: 100, offset: 0, sort: "recency_desc" });
    assert.ok(only.rows.every((r) => r.page_type === type));
    assert.equal(only.total, all.rows.filter((r) => r.page_type === type).length);
  }
  const page = await seedingOverview(db, { type: "all", search: null, limit: 3, offset: 2, sort: "recency_desc" });
  assert.equal(page.total, all.total);
  assert.deepEqual(times(page.rows), times(all.rows).slice(2, 5));
  const found = await seedingOverview(db, { type: "nomination", search: guest.name.toUpperCase(), limit: 100, offset: 0, sort: "recency_desc" });
  assert.ok(found.rows.some((r) => r.page_id === guest.page_id), "the search matches the name, case-insensitively");
});

/**
 * The orchestrator's contract: a nomination page's `page_id` is the retired RPC's, byte for byte.
 * The RPC's latest definition (its migration) runs in PGlite on the same rows; a nominee with an X
 * handle gets the RPC's id, one without gets the profile-id form (the RPC had no page for them).
 */
test("seeding overview: a nomination page_id is exactly the retired RPC's (the orchestrator's contract)", async () => {
  const db = await getDemoDb();
  const migration = readFileSync(join(process.cwd(), "supabase/migrations/20261007100000_podcast_hosts.sql"), "utf8");
  const fn = migration.match(/CREATE OR REPLACE FUNCTION public\.get_admin_seeding_overview\([\s\S]*?\n\$\$;/)?.[0];
  assert.ok(fn, "the RPC's definition is in its migration");
  await db.execute(sql.raw(fn));

  const free = (handle: "with" | "without") =>
    db
      .select({ id: profiles.id, xHandle: profiles.xHandle })
      .from(profiles)
      .where(
        and(
          handle === "with" ? isNotNull(profiles.xHandle) : isNull(profiles.xHandle),
          notExists(db.select({ one: sql`1` }).from(podcastNominationMetadata).where(and(eq(podcastNominationMetadata.podcastId, podcastId), eq(podcastNominationMetadata.nomineeProfileId, profiles.id)))),
        ),
      )
      .limit(1);
  const [withHandle] = await free("with");
  const [withoutHandle] = await free("without");
  assert.ok(withHandle?.xHandle && withoutHandle, "the fixtures have a nominee with and one without an X handle");
  await db.insert(podcastNominationMetadata).values([
    { podcastId, nomineeProfileId: withHandle.id, xHandle: withHandle.xHandle, whyThisMatters: "Because.", updatedAt: "2026-09-20T12:00:00.000Z" },
    { podcastId, nomineeProfileId: withoutHandle.id, whyThisMatters: "Because too.", updatedAt: "2026-09-21T12:00:00.000Z" },
  ]);

  const result = (await db.execute(sql`SELECT page_id, href FROM public.get_admin_seeding_overview('nomination', NULL, 100, 0, 'recency_desc')`)) as unknown;
  const rpcRows = (Array.isArray(result) ? result : (result as { rows: Row[] }).rows) as Row[];
  const bare = withHandle.xHandle!.replace(/^@/, "").toLowerCase();
  const rpcPage = rpcRows.find((r) => String(r.href).endsWith(`/guests/${bare}`));
  assert.ok(rpcPage, "the RPC has the nominee's page");

  const ours = (await seedingOverview(db, { type: "nomination", search: null, limit: 100, offset: 0, sort: "recency_desc" })).rows;
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  const slugOf = async (id: string) => (await db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.id, id)))[0].slug;
  const withSlug = await slugOf(withHandle.id);
  const mine = ours.find((r) => r.href === `/podcasts/${show.slug}/guests/${withSlug}`);
  assert.equal(mine?.page_id, rpcPage.page_id, "the same id the orchestrator already holds");
  const xLessPage = ours.find((r) => r.page_type === "nomination" && r.last_seeded_at === "2026-09-21T12:00:00.000Z");
  const idResult = (await db.execute(sql`SELECT md5(${podcastId}::text || '::' || ${withoutHandle.id}::text)::uuid AS id`)) as unknown;
  const [expected] = (Array.isArray(idResult) ? idResult : (idResult as { rows: Row[] }).rows) as Row[];
  assert.equal(xLessPage?.href, `/podcasts/${show.slug}/guests/${await slugOf(withoutHandle.id)}`);
  assert.equal(xLessPage?.page_id, expected.id, "the X-less nominee's id: the same formula over the profile id");
  assert.ok(!rpcRows.some((r) => r.page_id === xLessPage?.page_id), "an id the RPC never issued");
});
