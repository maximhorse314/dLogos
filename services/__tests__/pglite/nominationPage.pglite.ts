// The nomination page's four bundles (core, sections, discovery, viewer) against real SQL: demo
// mode's PGlite database and the demo fixtures. Byte parity with the reads before the builders:
// nominationBundles.pglite.ts. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import {
  appConfigs,
  nominationBoosts,
  nominationCatalysts,
  nominationShares,
  nominationSignatures,
  podcastEmbeddedMedia,
  podcastHosts,
  podcastNominationMetadata,
  podcasts as podcastsTable,
  profiles as profilesTable,
  topics as topicsTable,
} from "@/db/schema";
import {
  getNominationPageCore,
  getNominationPageDiscovery,
  getNominationPageSections,
  getNominationViewer,
} from "@/services/nominations";
import { getPublicPledgeStats } from "@/services/pledges";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, any>;
const fx = FIXTURES as Record<string, Row[]>;
const podcasts = fx.podcasts;
const profiles = fx.profiles;
const signatures = fx.nomination_signatures;
const metadata = fx.podcast_nomination_metadata;
const media = fx.podcast_embedded_media;
const shares = fx.nomination_shares;
const hosts = fx.podcast_hosts;
const catalysts = fx.nomination_catalysts;
const topicRows = fx.topics;

// The rich pair: the one with a metadata row (stats + deep dive on), media and shares.
const meta = metadata[0];
const podcast = podcasts.find((p) => p.id === meta.podcast_id)!;
const nominee = profiles.find((p) => p.id === meta.nominee_profile_id)!;
const pair = { podcastSlug: podcast.slug, nomineeSlug: nominee.slug };
const inPair = (r: Row) => r.podcast_id === podcast.id && r.nominee_profile_id === nominee.id;
const pairSignatures = signatures.filter(inPair).sort((a, b) => b.created_at.localeCompare(a.created_at));
const pairMedia = media.filter((m) => inPair(m) && m.status === "approved" && m.show_on_nomination);
const pairShares = shares.filter(inPair);
const pairTopics = topicRows.filter((t) => t.podcast_id === podcast.id && t.speaker_profile_id === nominee.id);
const showHosts = hosts.filter((h) => h.podcast_id === podcast.id);
const privateSignature = pairSignatures.find((s) => s.is_public === false)!;
const linkedSignature = pairSignatures.find((s) => s.signer_id && s.is_public !== false)!;

// The catalysts' pair (the pledge showcase).
const catalystPair = { podcastId: catalysts[0].podcast_id, nomineeId: catalysts[0].nominee_profile_id };

const UNKNOWN = { podcastSlug: podcast.slug, nomineeSlug: "nobody-000000" };

test("the fixture rows the bundles join are loaded", async () => {
  const db = await getDemoDb();
  const pairWhere = <T extends { podcastId: any; nomineeProfileId: any }>(t: T) => and(eq(t.podcastId, podcast.id), eq(t.nomineeProfileId, nominee.id));
  assert.ok(pairSignatures.length > 6 && privateSignature && linkedSignature);
  assert.equal((await db.select().from(nominationSignatures).where(pairWhere(nominationSignatures))).length, pairSignatures.length, "signatures");
  assert.equal((await db.select().from(podcastNominationMetadata).where(pairWhere(podcastNominationMetadata))).length, 1, "metadata");
  assert.ok(pairMedia.length > 0);
  assert.equal((await db.select().from(podcastEmbeddedMedia).where(pairWhere(podcastEmbeddedMedia))).length, pairMedia.length, "embedded media");
  assert.ok(pairShares.length > 0);
  assert.equal((await db.select().from(nominationShares).where(pairWhere(nominationShares))).length, pairShares.length, "shares");
  assert.ok(showHosts.length > 0);
  assert.equal((await db.select().from(podcastHosts).where(eq(podcastHosts.podcastId, podcast.id))).length, showHosts.length, "hosts");
  const hostProfiles = await db.select().from(profilesTable).where(inArray(profilesTable.id, showHosts.map((h) => h.profile_id)));
  assert.equal(hostProfiles.length, new Set(showHosts.map((h) => h.profile_id)).size, "host profiles");
  assert.ok(pairTopics.length > 0);
  assert.equal(
    (await db.select().from(topicsTable).where(and(eq(topicsTable.podcastId, podcast.id), eq(topicsTable.speakerProfileId, nominee.id)))).length,
    pairTopics.length,
    "topics",
  );
  const catalystRows = await db
    .select()
    .from(nominationCatalysts)
    .where(and(eq(nominationCatalysts.podcastId, catalystPair.podcastId), eq(nominationCatalysts.nomineeProfileId, catalystPair.nomineeId)));
  assert.equal(catalystRows.length, catalysts.length, "catalysts");
});

test("core: the pair's identity, nomination, counts and gated slices", async () => {
  const result = await getNominationPageCore(await getDemoDb(), { ...pair, sectionDefaults: { ...SECTION_VISIBILITY_DEFAULTS, hero_speaker_overlay: true } });
  const core = result!;
  assert.equal(core.podcast.id, podcast.id);
  assert.equal(core.podcast.slug, podcast.slug);
  assert.equal(core.nominee.id, nominee.id);
  assert.equal(core.signature_count, pairSignatures.length);
  assert.equal(core.nomination?.votes_count, pairSignatures.length);
  assert.equal(new Date(String(core.nomination?.first_vote_at)).toISOString(), new Date(pairSignatures.at(-1)!.created_at).toISOString());
  assert.deepEqual((core.nomination?.nominee as Row).id, nominee.id);
  assert.equal(core.metadata?.hook, meta.hook);
  assert.equal(core.sections.stats, true, "the metadata turns stats on");
  assert.equal(core.sections.deep_dive, true);
  assert.equal(core.shares_count, pairShares.length);
  assert.equal(core.page_views_count, Number(meta.page_views_count ?? 0));
  assert.deepEqual(
    core.host_profiles.map((h) => h.slug),
    showHosts.slice(0, 2).map((h) => profiles.find((p) => p.id === h.profile_id)!.slug),
  );
  const pledgeEnabled = (podcast.page_config as Row | null)?.pledge_enabled === true;
  assert.equal(core.pledge_enabled, pledgeEnabled);
  assert.equal(core.pledge_stats === null, !pledgeEnabled, "totals only where pledging is on");
  assert.deepEqual(core.money_flag_gates, { boosted: (podcast.page_config as Row | null)?.boost_enabled !== false, pledged: pledgeEnabled });
  assert.deepEqual(core.share_templates, []);
  assert.deepEqual(core.sponsors, []);
});

test("core: hosts and stat counts stay empty while their sections are off", async () => {
  const off = Object.fromEntries(Object.keys(SECTION_VISIBILITY_DEFAULTS).map((k) => [k, false]));
  const result = await getNominationPageCore(await getDemoDb(), { ...pair, sectionDefaults: off });
  const core = result!;
  // The metadata's own overrides still win over the defaults.
  assert.equal(core.sections.stats, true);
  assert.equal(core.sections.hero_speaker_overlay, false);
  assert.deepEqual(core.host_profiles, []);
});

test("core: a show taking pledges carries its public totals, read in the same statement", async () => {
  const db = await getDemoDb();
  const pledgePodcast = podcasts.find((p) => (p.page_config as Row | null)?.pledge_enabled === true)!;
  const sig = signatures.find((s) => s.podcast_id === pledgePodcast.id)!;
  const slug = profiles.find((p) => p.id === sig.nominee_profile_id)!.slug;
  const result = await getNominationPageCore(db, { podcastSlug: pledgePodcast.slug, nomineeSlug: slug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS });
  assert.equal(result?.pledge_enabled, true);
  assert.deepEqual(result?.pledge_stats, await getPublicPledgeStats(db, { podcastId: pledgePodcast.id, nomineeProfileId: sig.nominee_profile_id }));
});

test("core: a nomination's own pledging switch overrides the show's, both ways (nomination_pledge_enabled)", async () => {
  const db = await getDemoDb();
  const pledgePodcast = podcasts.find((p) => (p.page_config as Row | null)?.pledge_enabled === true)!;
  const sig = signatures.find((s) => s.podcast_id === pledgePodcast.id)!;
  const slug = profiles.find((p) => p.id === sig.nominee_profile_id)!.slug;
  const query = { podcastSlug: pledgePodcast.slug, nomineeSlug: slug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS };
  const where = and(eq(podcastNominationMetadata.podcastId, pledgePodcast.id), eq(podcastNominationMetadata.nomineeProfileId, sig.nominee_profile_id));
  const [had] = await db.select({ id: podcastNominationMetadata.id }).from(podcastNominationMetadata).where(where);
  if (!had) await db.insert(podcastNominationMetadata).values({ podcastId: pledgePodcast.id, nomineeProfileId: sig.nominee_profile_id });
  try {
    await db.update(podcastNominationMetadata).set({ pledgeEnabled: false }).where(where);
    const off = await getNominationPageCore(db, query);
    assert.equal(off?.pledge_enabled, false);
    assert.equal(off?.pledge_stats, null, "no totals for a nomination switched off");
    assert.equal(off?.money_flag_gates.pledged, false);
  } finally {
    if (had) await db.update(podcastNominationMetadata).set({ pledgeEnabled: null }).where(where);
    else await db.delete(podcastNominationMetadata).where(where);
  }
});

test("core: a show without its own switch follows pledge_enabled_by_default", async () => {
  const db = await getDemoDb();
  const plain = podcasts.find((p) => typeof (p.page_config as Row | null)?.pledge_enabled !== "boolean" && signatures.some((s) => s.podcast_id === p.id))!;
  const sig = signatures.find((s) => s.podcast_id === plain.id)!;
  const slug = profiles.find((p) => p.id === sig.nominee_profile_id)!.slug;
  const query = { podcastSlug: plain.slug, nomineeSlug: slug, sectionDefaults: SECTION_VISIBILITY_DEFAULTS };
  const [meta] = await db
    .select({ pledgeEnabled: podcastNominationMetadata.pledgeEnabled })
    .from(podcastNominationMetadata)
    .where(and(eq(podcastNominationMetadata.podcastId, plain.id), eq(podcastNominationMetadata.nomineeProfileId, sig.nominee_profile_id)));
  assert.equal(meta?.pledgeEnabled ?? null, null, "the pair carries no override of its own");
  assert.equal((await getNominationPageCore(db, query))?.pledge_enabled, false, "off while the default is unset");
  await db.insert(appConfigs).values({ key: "pledge_enabled_by_default", value: "true" }).onConflictDoUpdate({ target: appConfigs.key, set: { value: "true" } });
  try {
    assert.equal((await getNominationPageCore(db, query))?.pledge_enabled, true);
  } finally {
    await db.delete(appConfigs).where(eq(appConfigs.key, "pledge_enabled_by_default"));
  }
});

test("core: null for an unknown slug", async () => {
  const result = await getNominationPageCore(await getDemoDb(), { ...UNKNOWN, sectionDefaults: SECTION_VISIBILITY_DEFAULTS });
  assert.equal(result, null);
});

const subject = { podcastId: podcast.id, nomineeProfileId: nominee.id };
const ALL_ON = { ...SECTION_VISIBILITY_DEFAULTS, shape: true, featured_videos: true };

/** The show's `boost_enabled` set for one test (the bundle reads the switch in its own statement). */
async function withBoostSwitch<T>(db: Awaited<ReturnType<typeof getDemoDb>>, on: boolean, work: () => Promise<T>): Promise<T> {
  const [row] = await db.select({ config: podcastsTable.pageConfig }).from(podcastsTable).where(eq(podcastsTable.id, podcast.id));
  await db.update(podcastsTable).set({ pageConfig: { ...((row?.config as Row | null) ?? {}), boost_enabled: on } }).where(eq(podcastsTable.id, podcast.id));
  try {
    return await work();
  } finally {
    await db.update(podcastsTable).set({ pageConfig: row?.config ?? null }).where(eq(podcastsTable.id, podcast.id));
  }
}

test("sections: by the route's slugs, first pages with true totals, redacted supporters and their money flags, in one statement", async () => {
  const db = await getDemoDb();
  const signer = linkedSignature.signer_id as string;
  const [boost] = await db.insert(nominationBoosts).values({ podcastId: podcast.id, nomineeProfileId: nominee.id, profileId: signer, amountCents: 2500, status: "paid" }).returning({ id: nominationBoosts.id });
  try {
    const limits = { signatures: 6, topics: 2 };
    const s = (await withBoostSwitch(db, true, () => getNominationPageSections(db, { pair, sectionDefaults: ALL_ON, limits })))!;

    assert.equal(s.total_signatures, pairSignatures.length);
    assert.deepEqual(s.signatures.map((r) => r.id), pairSignatures.slice(0, 6).map((r) => r.id), "newest first");
    assert.equal(s.total_featured_signatures, pairSignatures.filter((r) => r.is_featured).length);
    assert.equal(s.featured_signatures.length, Math.min(6, s.total_featured_signatures));
    for (const row of s.signatures) {
      const boosted = row.signer_id === signer;
      assert.equal(row.boosted, boosted);
      assert.equal(row.boost_amount_cents, boosted ? 2500 : null);
    }
    const off = (await withBoostSwitch(db, false, () => getNominationPageSections(db, { pair, sectionDefaults: ALL_ON, limits })))!;
    assert.ok(off.signatures.every((r) => r.boosted === false), "a show with boosting off shows no boost (its switch, read in the statement)");

    const all = (await getNominationPageSections(db, { pair: subject, sectionDefaults: ALL_ON, limits: { signatures: 50 } }))!;
    assert.equal(all.signatures.length, pairSignatures.length, "by ids too");
    const redacted = all.signatures.find((r) => r.id === privateSignature.id)!;
    assert.equal(redacted.first_name, null);
    assert.equal(redacted.last_name, null);
    assert.equal(redacted.display_name, "Anonymous");
    assert.equal(redacted.signer, null);
    const linked = all.signatures.find((r) => r.id === linkedSignature.id)!;
    assert.equal(linked.first_name, linkedSignature.first_name);
    assert.equal((linked.signer as Row).id, linkedSignature.signer_id, "a public signer is joined");

    const pairStatements = pairTopics.filter((t) => t.type === "statement");
    const pairQuestions = pairTopics.filter((t) => t.type === "question");
    assert.equal(s.total_topics, pairStatements.length);
    assert.equal(s.total_questions, pairQuestions.length);
    assert.equal(s.topics.length, Math.min(2, pairStatements.length));
    assert.equal(s.questions.length, Math.min(2, pairQuestions.length));
    assert.equal(s.limits.signatures, 6);
    assert.equal(s.limits.videos, 12, "an unset limit takes the default");
  } finally {
    await db.delete(nominationBoosts).where(eq(nominationBoosts.id, boost.id));
  }
});

test("sections: a hidden section comes back empty; supporters always load; an unknown slug is null", async () => {
  const off = Object.fromEntries(Object.keys(SECTION_VISIBILITY_DEFAULTS).map((k) => [k, false]));
  const s = (await getNominationPageSections(await getDemoDb(), { pair, sectionDefaults: off }))!;
  assert.deepEqual([s.topics, s.questions, s.videos], [[], [], []]);
  assert.equal(s.total_topics, 0);
  assert.equal(s.total_signatures, pairSignatures.length);
  assert.equal(await getNominationPageSections(await getDemoDb(), { pair: UNKNOWN, sectionDefaults: off }), null);
});

test("discovery: other nominees on the show and other shows for the nominee, by signatures", async () => {
  const d = (await getNominationPageDiscovery(await getDemoDb(), { pair, limits: { other_nominees: 3, cross_podcast: 100 } }))!;

  const others = new Map<string, number>();
  for (const s of signatures) if (s.podcast_id === podcast.id && s.nominee_profile_id !== nominee.id) others.set(s.nominee_profile_id, (others.get(s.nominee_profile_id) ?? 0) + 1);
  const expectedCounts = Array.from(others.values()).sort((a, b) => b - a).slice(0, 3);
  assert.deepEqual(d.other_nominees.map((r) => r.votes_count), expectedCounts);
  for (const row of d.other_nominees) {
    const id = (row.nominee as Row).id;
    assert.equal(row.votes_count, others.get(id));
    assert.equal(row.podcast_id, podcast.id);
    assert.equal((row.nominee as Row).slug, profiles.find((p) => p.id === id)!.slug);
  }

  const shows = new Map<string, number>();
  for (const s of signatures) if (s.nominee_profile_id === nominee.id) shows.set(s.podcast_id, (shows.get(s.podcast_id) ?? 0) + 1);
  assert.equal(d.cross_podcast_votes.length, shows.size);
  for (const row of d.cross_podcast_votes) {
    assert.equal(row.votes_count, shows.get(row.podcast_id as string));
    assert.equal((row.podcast as Row).id, row.podcast_id);
  }
});

test("viewer: the signer's own signature and profile", async () => {
  const signerProfile = profiles.find((p) => p.id === linkedSignature.signer_id)!;
  const result = await getNominationViewer(await getDemoDb(), { pair, profileId: signerProfile.id, email: "SOMEONE.else@example.com" });
  const v = result!;
  assert.equal(v.signature?.id, linkedSignature.id, "found by profile");
  assert.equal(v.signature?.email, linkedSignature.email, "the whole row, in snake_case");
  assert.equal(v.profile?.id, signerProfile.id);
  assert.equal(v.invite_code, linkedSignature.invite_code ?? null);
});

test("viewer: found by address; nothing for a stranger; null with no identity", async () => {
  const db = await getDemoDb();
  const byEmail = await getNominationViewer(db, { pair, profileId: null, email: privateSignature.email.toUpperCase() });
  assert.equal(byEmail?.signature?.id, privateSignature.id);
  assert.equal(byEmail?.profile, null);
  const stranger = await getNominationViewer(db, { pair, profileId: null, email: "nobody@example.com" });
  assert.equal(stranger?.signature, null);
  assert.equal((await getNominationViewer(db, { pair, profileId: null, email: null })), null);
});

// Mutates the database, so it runs last (each test file has its own process and PGlite).
test("viewer: signer stats and the profile's name backfill", async () => {
  const db = await getDemoDb();
  const signerProfile = profiles.find((p) => p.id === linkedSignature.signer_id)!;
  await db.update(nominationSignatures).set({ inviteCode: "ABC123" }).where(eq(nominationSignatures.id, linkedSignature.id));
  const referrers = pairSignatures.filter((s) => s.id !== linkedSignature.id).slice(0, 2);
  await db.update(nominationSignatures).set({ referrerCode: "ABC123" }).where(inArray(nominationSignatures.id, referrers.map((s) => s.id)));
  await db.update(profilesTable).set({ firstName: null }).where(eq(profilesTable.id, signerProfile.id));

  const result = await getNominationViewer(db, { pair, profileId: signerProfile.id, email: linkedSignature.email });
  const v = result!;
  assert.equal(v.invite_code, "ABC123");
  const stats = v.signer_stats!;
  assert.equal(stats.signature_id, linkedSignature.id);
  assert.equal(stats.total_signatures, pairSignatures.length);
  assert.equal(stats.signatures_since_you, pairSignatures.filter((s) => s.created_at > linkedSignature.created_at).length);
  assert.equal(stats.share_views, referrers.length);
  assert.equal(stats.next_milestone, 100);
  assert.equal(stats.signatures_to_milestone, 100 - pairSignatures.length);
  const latestNamed = signatures
    .filter((s) => s.email.toLowerCase() === linkedSignature.email.toLowerCase())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  assert.equal(v.profile?.first_name, latestNamed.first_name, "first name backfilled from the latest signature");
  assert.equal(v.profile?.last_name, signerProfile.last_name);
});
