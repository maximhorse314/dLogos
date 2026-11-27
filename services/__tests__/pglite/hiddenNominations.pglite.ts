// A hidden nomination (`page_config.hidden`) against every public ranking and count, on PGlite
// (demo fixtures). `npm run test:pglite`. Each file runs in its own process, so the rows inserted
// below reach no other file.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import {
  exploreFeaturedNominations,
  nominationSignatures,
  podcastNominationMetadata,
  podcasts as podcastsTable,
  profiles as profilesTable,
  topicVotes,
  topics as topicsTable,
} from "@/db/schema";
import {
  countNominations,
  countPodcasts,
  countSpeakers,
  getSiteTotals,
  listEmergingPodcasts,
  listFeaturedNominations,
  listSiteActivity,
  listTopQuestions,
  rankNominations,
  rankPodcasts,
  rankSpeakers,
} from "@/services/discovery";
import { getNominationGate } from "@/services/nominations/gate";
import { getNominationPageDiscovery } from "@/services/nominations/discovery";
import { loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";
import { getPodcastCounts, getPodcastPageBundle, listPodcastCardsBySlug } from "@/services/podcasts";
import { listFanActivity, rankPodcastNominees } from "@/services/discovery";
import { IDS } from "@/mocks/demo/fixtures/ids";
import { topNomination, topPodcast, topProfile } from "@/app/_shared/lib/savedPages";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profiles = FIXTURES.profiles as Row[];
const podcasts = FIXTURES.podcasts as Row[];

// The saved-page pick reads through `app/_shared/lib/discovery.ts`, which takes PGlite in demo mode.
const savedDemo = process.env.DEMO_MODE;
process.env.DEMO_MODE = "1";
after(() => {
  if (savedDemo === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedDemo;
});

const pairKey = (podcastId: unknown, nomineeId: unknown) => `${podcastId}:${nomineeId}`;
const byPair = new Map<string, Row[]>();
for (const s of signatures) byPair.set(pairKey(s.podcast_id, s.nominee_profile_id), [...(byPair.get(pairKey(s.podcast_id, s.nominee_profile_id)) ?? []), s]);
// The fixtures' own hidden pair (Vitalik on Bankless), and the top pair, which the test hides too.
const fixtureHidden = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => pairKey(m.podcast_id, m.nominee_profile_id)),
);
const [topPair, topRows] = Array.from(byPair.entries())
  .filter(([key]) => !fixtureHidden.has(key))
  .sort((a, b) => b[1].length - a[1].length)[0];
const [topPodcastId, topNomineeId] = topPair.split(":");
const hiddenKeys = new Set([...Array.from(fixtureHidden), topPair]);
const visibleSignatures = signatures.filter((s) => !hiddenKeys.has(pairKey(s.podcast_id, s.nominee_profile_id)));
const visiblePairs = Array.from(byPair.keys()).filter((key) => !hiddenKeys.has(key));

// The ghost: a new show and a new person whose only nomination is hidden, with more signatures
// (all recent) than any fixture pair, so it would lead every ranking and every window.
const ghost = {
  podcastId: randomUUID(),
  podcastSlug: "ghost-show",
  nomineeId: randomUUID(),
  nomineeSlug: "ghost-guest",
  handle: "ghostguest",
  votes: topRows.length + 5,
};
const ghostPair = pairKey(ghost.podcastId, ghost.nomineeId);
// A flag that is not JSON `true` hides nothing, for the nomination page or the rankings.
const decoyPair = visiblePairs[0];
const [decoyPodcastId, decoyNomineeId] = decoyPair.split(":");
const signer = profiles.find((p) => p.profile_type === "user") ?? profiles[0];
const questionId = randomUUID();
const decoyQuestionId = randomUUID();
const decoyHandle = String(byPair.get(decoyPair)![0].x_handle ?? "decoy");

before(async () => {
  const db = await getDemoDb();
  await db.insert(podcastsTable).values({ id: ghost.podcastId, name: "Ghost Show", slug: ghost.podcastSlug, featuredIndex: 1 });
  await db.insert(profilesTable).values({ id: ghost.nomineeId, slug: ghost.nomineeSlug, xHandle: `@${ghost.handle}`, firstName: "Ghost", lastName: "Guest", profileType: "reserved", xFollowerCount: 10_000_000 });
  for (let i = 0; i < ghost.votes; i++) {
    await db.insert(nominationSignatures).values({
      podcastId: ghost.podcastId,
      nomineeProfileId: ghost.nomineeId,
      xHandle: `@${ghost.handle}`,
      signerId: String(signer.id),
      firstName: "Ghost",
      lastName: `Fan${i}`,
      email: `ghost-${i}@example.com`,
      inviteCode: `GHOST${i}`,
      isPublic: true,
    });
  }
  await db.insert(podcastNominationMetadata).values([
    { podcastId: ghost.podcastId, nomineeProfileId: ghost.nomineeId, pageConfig: { hidden: true } },
    { podcastId: topPodcastId, nomineeProfileId: topNomineeId, pageConfig: { hidden: true, order: [] } },
    { podcastId: decoyPodcastId, nomineeProfileId: decoyNomineeId, pageConfig: { hidden: "true" } },
  ]).onConflictDoUpdate({ target: [podcastNominationMetadata.podcastId, podcastNominationMetadata.nomineeProfileId], set: { pageConfig: sql`excluded.page_config` } });
  await db.insert(topicsTable).values([
    {
      id: questionId,
      type: "question",
      title: "What would the ghost ask?",
      creatorId: String(signer.id),
      podcastId: ghost.podcastId,
      speakerProfileId: ghost.nomineeId,
      speakerXHandle: `@${ghost.handle}`,
    },
    { id: decoyQuestionId, type: "question", title: "A visible question", creatorId: String(signer.id), podcastId: decoyPodcastId, speakerProfileId: decoyNomineeId, speakerXHandle: decoyHandle },
  ]);
  await db.insert(topicVotes).values(profiles.slice(0, 5).map((p) => ({ topicId: questionId, voterId: String(p.id) })));
  await db.insert(exploreFeaturedNominations).values([
    { position: 1, podcastId: ghost.podcastId, xHandle: `@${ghost.handle}` },
    { position: 2, podcastId: decoyPodcastId, xHandle: decoyHandle },
  ]);
});

const keysOf = (rows: { podcast: { id: string }; nominee: { id: string } }[]) => rows.map((r) => pairKey(r.podcast.id, r.nominee.id));

test("parity with the nomination page: the gate calls the ghost and the top pair hidden, not the decoy", async () => {
  const db = await getDemoDb();
  const gate = async (podcastId: string, nomineeId: string) => {
    const podcastSlug = podcastId === ghost.podcastId ? ghost.podcastSlug : String(podcasts.find((p) => p.id === podcastId)!.slug);
    const nomineeSlug = nomineeId === ghost.nomineeId ? ghost.nomineeSlug : String(profiles.find((p) => p.id === nomineeId)!.slug);
    return await getNominationGate(db, { podcastSlug, nomineeSlug });
  };
  assert.equal((await gate(ghost.podcastId, ghost.nomineeId))?.hidden, true);
  assert.equal((await gate(topPodcastId, topNomineeId))?.hidden, true);
  assert.equal((await gate(decoyPodcastId, decoyNomineeId))?.hidden, false);
});

test("no nomination ranking has a hidden pair, whatever the sort, window or filter", async () => {
  const db = await getDemoDb();
  const queries = [
    { limit: 500 },
    { limit: 500, windowDays: 7 },
    { limit: 500, windowDays: 30 },
    { limit: 500, sort: "newest" as const },
    { limit: 500, podcastId: ghost.podcastId },
    { limit: 500, nomineeProfileId: ghost.nomineeId },
    { limit: 500, podcastId: topPodcastId },
  ];
  for (const query of queries) {
    const keys = keysOf((await rankNominations(db, query)));
    assert.ok(!keys.some((key) => key === ghostPair || hiddenKeys.has(key)), JSON.stringify(query));
  }
  const all = keysOf((await rankNominations(db, { limit: 500 })));
  assert.ok(all.includes(decoyPair), "a non-boolean flag hides nothing");
  assert.deepEqual(all.sort(), [...visiblePairs].sort());
});

test("a show or a person whose only nomination is hidden is not ranked; counts leave hidden pairs out", async () => {
  const db = await getDemoDb();
  for (const sort of ["votes", "window", "nominations"] as const) {
    const rows = (await rankPodcasts(db, { sort, windowDays: 30, limit: 500 }));
    assert.ok(!rows.some((p) => p.id === ghost.podcastId), sort);
  }
  for (const sort of ["votes", "week", "month", "followers"] as const) {
    const rows = (await rankSpeakers(db, { sort, limit: 500 }));
    assert.ok(!rows.some((p) => p.id === ghost.nomineeId), sort);
  }
  const show = (await rankPodcasts(db, { sort: "votes", limit: 500 })).find((p) => p.id === topPodcastId);
  const visibleOnShow = visibleSignatures.filter((s) => s.podcast_id === topPodcastId);
  assert.equal(show?.votes ?? 0, visibleOnShow.length);
  if (show) assert.equal(show.nominations, new Set(visibleOnShow.map((s) => s.nominee_profile_id)).size);
  const person = (await rankSpeakers(db, { sort: "votes", limit: 500 })).find((p) => p.id === topNomineeId);
  assert.equal(person?.votes ?? 0, visibleSignatures.filter((s) => s.nominee_profile_id === topNomineeId).length);
  // The fixtures' hidden pair is its show's and its nominee's only nomination.
  for (const key of Array.from(fixtureHidden)) {
    const [podcastId, nomineeId] = key.split(":");
    if (!visibleSignatures.some((s) => s.podcast_id === podcastId)) assert.ok(!(await rankPodcasts(db, { sort: "votes", limit: 500 })).some((p) => p.id === podcastId));
    if (!visibleSignatures.some((s) => s.nominee_profile_id === nomineeId)) assert.ok(!(await rankSpeakers(db, { sort: "votes", limit: 500 })).some((p) => p.id === nomineeId));
  }
});

test("the curated rotation keeps its shows, without the hidden pairs' counts", async () => {
  const rows = (await listEmergingPodcasts(await getDemoDb(), { limit: 50, windowDays: 30 }));
  const ghostShow = rows.find((p) => p.id === ghost.podcastId);
  assert.deepEqual([ghostShow?.votes, ghostShow?.votesWindow, ghostShow?.nominations], [0, 0, 0]);
});

test("site totals, top questions and pinned nominations leave the hidden pairs out", async () => {
  const db = await getDemoDb();
  const totals = (await getSiteTotals(db));
  assert.equal(totals.votes, visibleSignatures.length);
  assert.equal(totals.nominations, visiblePairs.length);
  const questions = (await listTopQuestions(db, { limit: 50 }));
  // The fixture questions on a hidden pair (the top one, which this file hides) are gone; the
  // listable ones (not AI-written, on a show and a handle) on visible pairs and the decoy's stay.
  const visibleQuestions = (FIXTURES.topics as Row[])
    .filter((t) => t.type === "question" && t.source !== "ai" && t.podcast_id && t.speaker_x_handle)
    .filter((t) => !hiddenKeys.has(pairKey(t.podcast_id, t.speaker_profile_id)))
    .map((t) => String(t.id));
  assert.deepEqual(questions.map((q) => q.id).sort(), [...visibleQuestions, decoyQuestionId].sort());
  const pins = (await listFeaturedNominations(db));
  assert.deepEqual(pins.map((p) => p.position), [2]);
});

test("live counts read a hidden pair as zero", async () => {
  const db = await getDemoDb();
  const nominations = (await countNominations(db, [
    { podcastId: ghost.podcastId, nomineeProfileId: ghost.nomineeId },
    { podcastId: decoyPodcastId, nomineeProfileId: decoyNomineeId },
  ]));
  assert.deepEqual(Array.from(nominations.keys()), [decoyPair]);
  assert.equal((await countPodcasts(db, [ghost.podcastId])).size, 0);
  assert.equal((await countSpeakers(db, [ghost.nomineeId])).size, 0);
});

test("the saved-page picks never choose a hidden page", async () => {
  const nomination = await topNomination();
  assert.ok(nomination && nomination.slug !== ghost.podcastSlug);
  assert.notEqual(`${nomination.slug}:${nomination.xHandle}`, `${podcasts.find((p) => p.id === topPodcastId)!.slug}:${profiles.find((p) => p.id === topNomineeId)!.slug}`);
  assert.notEqual((await topPodcast())?.slug, ghost.podcastSlug);
  assert.notEqual((await topProfile())?.slug, ghost.nomineeSlug);
});

const slugOfPodcast = (id: string) => (id === ghost.podcastId ? ghost.podcastSlug : String(podcasts.find((p) => p.id === id)!.slug));
const slugOfNominee = (id: string) => (id === ghost.nomineeId ? ghost.nomineeSlug : String(profiles.find((p) => p.id === id)!.slug));
const hiddenPages = [...Array.from(hiddenKeys), ghostPair].map((key) => {
  const [podcastId, nomineeId] = key.split(":");
  return `/podcasts/${slugOfPodcast(podcastId)}/guests/${slugOfNominee(nomineeId)}`;
});

test("the landing's activity band has no vote or topic on a hidden pair", async () => {
  const { rows } = await listSiteActivity(await getDemoDb(), { limit: 500 });
  const pageOf = (row: (typeof rows)[number]) => `/podcasts/${row.podcast?.slug}/guests/${row.nominee?.slug}`;
  assert.ok(!rows.some((row) => hiddenPages.includes(pageOf(row))), "no row links a hidden page");
  const votes = rows.filter((row) => row.kind === "vote").map((row) => row.id);
  const team = profiles.filter((p) => p.username === "dlogosxyz").map((p) => p.id);
  const publicVisible = visibleSignatures.filter((s) => s.is_public !== false && !team.includes(s.signer_id)).map((s) => String(s.id));
  assert.deepEqual(votes.sort(), publicVisible.sort());
  const topicIds = rows.filter((row) => row.kind !== "vote").map((row) => row.id);
  assert.ok(!topicIds.includes(questionId), "the ghost's question is out");
  assert.ok(topicIds.includes(decoyQuestionId), "a visible pair's question stays");
});

test("related nominations on a nomination page never list a hidden pair", async () => {
  const db = await getDemoDb();
  for (const key of visiblePairs) {
    const [podcastId, nomineeId] = key.split(":");
    const data = (await getNominationPageDiscovery(db, { pair: { podcastSlug: slugOfPodcast(podcastId), nomineeSlug: slugOfNominee(nomineeId) } }))!;
    const others = data.other_nominees.map((n) => pairKey(podcastId, (n.nominee as { id: string }).id));
    const shows = data.cross_podcast_votes.map((v) => pairKey(v.podcast_id, nomineeId));
    assert.deepEqual(others.sort(), visiblePairs.filter((k) => k.startsWith(`${podcastId}:`) && k !== key).sort(), `others on ${key}`);
    assert.deepEqual(shows.sort(), visiblePairs.filter((k) => k.endsWith(`:${nomineeId}`)).sort(), `shows for ${key}`);
  }
});

test("the helper the post-filtered reads use (nominations.listHiddenPairs) finds every hidden pair", async () => {
  const pairs = (await loadHiddenNominations()).map((h) => pairKey(h.podcastId, h.nomineeProfileId)).sort();
  const expected = [...Array.from(fixtureHidden), pairKey(ghost.podcastId, ghost.nomineeId), pairKey(topPodcastId, topNomineeId)].sort();
  assert.deepEqual(pairs, Array.from(new Set(expected)).sort());
});

// ── The podcast page (Drizzle): its leaderboard, counts, similar-pod cards, bundle and fan board ──

const onShow = (podcastId: string) => visibleSignatures.filter((s) => s.podcast_id === podcastId);
const nomineesOf = (rows: Row[]) => new Set(rows.map((s) => s.nominee_profile_id)).size;

test("a show's leaderboard and its nominee total leave the hidden pair out", async () => {
  const db = await getDemoDb();
  const top = (await rankPodcastNominees(db, { podcastId: topPodcastId, limit: 500 }));
  assert.ok(!top.rows.some((r) => r.nominee_profile_id === topNomineeId));
  assert.equal(top.total, nomineesOf(onShow(topPodcastId)));
  assert.deepEqual(top.rows.map((r) => r.total_count).reduce((a, b) => a + b, 0), onShow(topPodcastId).length);
  assert.deepEqual((await rankPodcastNominees(db, { podcastId: ghost.podcastId, limit: 500 })), { rows: [], total: 0 });
  const decoy = (await rankPodcastNominees(db, { podcastId: decoyPodcastId, limit: 500 }));
  assert.ok(decoy.rows.some((r) => r.nominee_profile_id === decoyNomineeId), "a non-boolean flag hides nothing");
});

test("a show's hero counts and its similar-pod card count no hidden signature", async () => {
  const db = await getDemoDb();
  const counts = (await getPodcastCounts(db, { podcastId: topPodcastId }))!;
  assert.deepEqual([counts.votes, counts.nominees], [onShow(topPodcastId).length, nomineesOf(onShow(topPodcastId))]);
  const ghostCounts = (await getPodcastCounts(db, { podcastId: ghost.podcastId }))!;
  assert.deepEqual([ghostCounts.votes, ghostCounts.nominees], [0, 0]);
  const topSlug = slugOfPodcast(topPodcastId);
  const cards = (await listPodcastCardsBySlug(db, { slugs: [topSlug, ghost.podcastSlug] }))!;
  assert.deepEqual([cards[topSlug].votes, cards[topSlug].nominees], [onShow(topPodcastId).length, nomineesOf(onShow(topPodcastId))]);
  assert.deepEqual([cards[ghost.podcastSlug].votes, cards[ghost.podcastSlug].nominees], [0, 0]);
});

test("the podcast bundle: no hidden nominee row, count or fan point", async () => {
  const db = await getDemoDb();
  // Turn the fan board on for the ghost show (off by default): every point on it is a hidden signature.
  await db.update(podcastsTable).set({ pageConfig: { hero: { show_top_fans: true } } }).where(eq(podcastsTable.id, ghost.podcastId));
  const ghostBundle = (await getPodcastPageBundle(db, { slug: ghost.podcastSlug, limits: { nominations: 50 } }))!;
  assert.deepEqual(ghostBundle.nominations, []);
  assert.deepEqual(ghostBundle.top_fans, []);
  assert.equal(ghostBundle.nomination_signatures_count, 0);
  assert.equal(ghostBundle.total_nominees, 0);
  assert.deepEqual(ghostBundle.field_counts, [{ field: null, nomination_count: 0 }]);

  const topBundle = (await getPodcastPageBundle(db, { slug: slugOfPodcast(topPodcastId), limits: { nominations: 50 } }))!;
  assert.ok(!topBundle.nominations!.some((n) => n.nominee_profile_id === topNomineeId));
  assert.equal(topBundle.nomination_signatures_count, onShow(topPodcastId).length);
  assert.equal(topBundle.total_nominees, nomineesOf(onShow(topPodcastId)));
});

// ── The fixtures' own hidden pair: Vitalik on Bankless is hidden, Marcus voted on it (the speaker
// page's board, stats and fans: services/__tests__/pglite/nominationLists.pglite.ts) ──

test("demo: a voter's activity has no vote on the hidden pair", async () => {
  const { rows } = await listFanActivity(await getDemoDb(), { profileId: IDS.voterMarcus, page: 1, perPage: 50 });
  assert.ok(!rows.some((row) => row.kind === "vote" && row.podcast?.id === IDS.podcastBankless && row.nominee?.id === IDS.profVitalik), "the hidden vote is out");
  assert.ok(rows.length > 0, "the voter's other activity stays");
});
