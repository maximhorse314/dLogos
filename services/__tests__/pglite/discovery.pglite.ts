// The discovery rankings and live counts against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
// Each file runs in its own process, so the signatures inserted below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { blogPosts, nominationSignatures, podcasts as podcastsTable, profiles as profilesTable, topics as topicsTable } from "@/db/schema";
import {
  countNominations,
  countPodcasts,
  countSpeakers,
  countTopicVotes,
  listNominationActivity,
  getTopShowNewestEpisode,
  getNominationHighlights,
  getSiteTotals,
  listEmergingPodcasts,
  listLatestPosts,
  listSiteActivity,
  listTopQuestions,
  rankNominations,
  rankPodcasts,
  rankSpeakers,
} from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const topicRows = FIXTURES.topics as Row[];
const topicVoteRows = FIXTURES.topic_votes as Row[];
const posts = FIXTURES.blog_posts as Row[];

const pairKey = (s: Row) => `${s.podcast_id}:${s.nominee_profile_id}`;
const byPair = new Map<string, Row[]>();
for (const s of signatures) byPair.set(pairKey(s), [...(byPair.get(pairKey(s)) ?? []), s]);
// The fixtures' hidden pair is in no ranking or count (hiddenNominations.pglite.ts).
const hidden = new Set(
  (FIXTURES.podcast_nomination_metadata as Row[])
    .filter((m) => (m.page_config as { hidden?: unknown } | null)?.hidden === true)
    .map((m) => `${m.podcast_id}:${m.nominee_profile_id}`),
);
const pairs = Array.from(byPair.entries())
  .filter(([key]) => !hidden.has(key))
  .sort((a, b) => b[1].length - a[1].length);
const [topPair, topRows] = pairs[0];
const [topPodcastId, topNomineeId] = topPair.split(":");

// Two fresh signatures on the smallest pair, so the windowed counts have something to find.
const [freshPair] = pairs[pairs.length - 1];
const [freshPodcastId, freshNomineeId] = freshPair.split(":");
const freshSigner = profiles.find((p) => p.profile_type === "user") ?? profiles[0];

async function db() {
  const handle = await getDemoDb();
  const [{ n }] = await handle.select({ n: sql<number>`count(*)::int` }).from(nominationSignatures).where(sql`${nominationSignatures.email} like 'fresh-%'`);
  if (Number(n) === 0) {
    for (const i of [1, 2]) {
      await handle.insert(nominationSignatures).values({
        podcastId: freshPodcastId,
        nomineeProfileId: freshNomineeId,
        signerId: String(freshSigner.id),
        firstName: "Fresh",
        lastName: `Fan${i}`,
        email: `fresh-${i}@example.com`,
        inviteCode: `FRESH${i}`,
        createdAt: sql`now() - interval '${sql.raw(String(i))} days'` as unknown as string,
      });
    }
  }
  return handle;
}

test("the fixture rows the rankings join are loaded", async () => {
  const handle = await getDemoDb();
  assert.equal((await handle.select({ id: podcastsTable.id }).from(podcastsTable)).length, podcasts.length, "podcasts");
  assert.equal((await handle.select({ id: profilesTable.id }).from(profilesTable)).length, profiles.length, "profiles");
  assert.equal((await handle.select({ id: nominationSignatures.id }).from(nominationSignatures)).length, signatures.length, "signatures");
  assert.equal((await handle.select({ id: topicsTable.id }).from(topicsTable)).length, topicRows.length, "topics");
  assert.equal((await handle.select({ id: blogPosts.id }).from(blogPosts)).length, posts.length, "posts");
});

test("ranks nominations by signatures, with the show and the nominee", async () => {
  const result = await rankNominations(await getDemoDb(), { limit: 3 });
  const [first] = result;
  assert.equal(first.votes, topRows.length);
  assert.equal(`${first.podcast.id}:${first.nominee.id}`, topPair);
  const podcast = podcasts.find((p) => p.id === topPodcastId)!;
  assert.equal(first.podcast.slug, podcast.slug);
  assert.equal(first.nominee.id, topNomineeId);
  assert.ok(first.nominee.name.length > 0);
  assert.ok(result.every((row, i, all) => i === 0 || all[i - 1].votes >= row.votes));
});

test("a window counts only recent signatures; a filter narrows to one show or one nominee", async () => {
  const handle = await db();
  const recent = await rankNominations(handle, { limit: 10, windowDays: 7 });
  const fresh = recent.find((row) => `${row.podcast.id}:${row.nominee.id}` === freshPair);
  assert.equal(fresh?.votes, 2);
  const byShow = await rankNominations(handle, { limit: 50, podcastId: topPodcastId });
  assert.ok(byShow.length > 0 && byShow.every((row) => row.podcast.id === topPodcastId));
  const byNominee = await rankNominations(handle, { limit: 50, nomineeProfileId: topNomineeId });
  assert.ok(byNominee.every((row) => row.nominee.id === topNomineeId));
  const newest = await rankNominations(handle, { limit: 50, sort: "newest" });
  const times = newest.map((row) => Date.parse(row.firstVoteAt ?? ""));
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] >= t));
});

test("ranks shows with their nominees, votes and window", async () => {
  const handle = await db();
  const all = await rankPodcasts(handle, { sort: "votes", limit: 20, windowDays: 30 });
  const top = all[0];
  const showRows = signatures.filter((s) => s.podcast_id === top.id);
  const extra = top.id === freshPodcastId ? 2 : 0;
  assert.equal(top.votes, showRows.length + extra);
  assert.equal(top.nominations, new Set(showRows.map((s) => s.nominee_profile_id)).size);
  const windowed = await rankPodcasts(handle, { sort: "window", limit: 20, windowDays: 7 });
  assert.ok(windowed.some((row) => row.id === freshPodcastId && row.votesWindow >= 2));
  assert.ok(windowed.every((row) => row.votesWindow > 0));
});

test("lists the featured rotation in order", async () => {
  const featured = podcasts.filter((p) => Number(p.featured_index) > 0).sort((a, b) => Number(a.featured_index) - Number(b.featured_index));
  const result = await listEmergingPodcasts(await getDemoDb(), { limit: 12 });
  assert.deepEqual(result.map((p) => p.id), featured.slice(0, 12).map((p) => p.id));
});

test("ranks speakers by votes, by window and by audience", async () => {
  const handle = await db();
  const byVotes = await rankSpeakers(handle, { sort: "votes", limit: 50 });
  const counts = new Map<string, number>();
  for (const s of signatures) counts.set(String(s.nominee_profile_id), (counts.get(String(s.nominee_profile_id)) ?? 0) + 1);
  counts.set(freshNomineeId, (counts.get(freshNomineeId) ?? 0) + 2);
  for (const row of byVotes) assert.equal(row.votes, counts.get(row.id));
  // The fresh votes put their nominee in the week's ranking (the demo's own recent votes may lead it).
  const byWindow = (await rankSpeakers(handle, { sort: "week", limit: 50 }));
  const fresh = byWindow.find((row) => row.id === freshNomineeId);
  assert.ok(fresh && fresh.votes7d >= 2 && fresh.votes30d >= 2);
  assert.ok(byWindow.every((row, i) => i === 0 || byWindow[i - 1].votes7d >= row.votes7d), "most recent votes first");
  const byAudience = await rankSpeakers(handle, { sort: "followers", limit: 50 });
  const followers = byAudience.map((row) => row.followers);
  assert.ok(followers.every((f, i) => i === 0 || followers[i - 1] >= f));
});

test("counts the site", async () => {
  const handle = await getDemoDb();
  const result = await getSiteTotals(handle);
  const data = result;
  assert.equal(data.podcasts, podcasts.length);
  assert.equal(data.profiles, profiles.length);
  assert.ok(data.votes >= signatures.filter((s) => !hidden.has(pairKey(s))).length);
  assert.ok(data.nominations >= Array.from(byPair.keys()).filter((key) => !hidden.has(key)).length);
  assert.equal(data.speakers, profiles.filter((p) => p.profile_type === "reserved" || p.node_type === "kol").length);
});

test("the podcast and profile totals are the planner's estimates once a table is analyzed, never a scan", async () => {
  const db = await getDemoDb();
  await db.execute(sql`analyze podcasts`);
  await db.execute(sql`analyze profiles`);
  // Production's statistics, not the table: what the estimate reads.
  await db.execute(sql`update pg_class set reltuples = 2800000 where oid = 'public.podcasts'::regclass`);
  await db.execute(sql`update pg_class set reltuples = 25000 where oid = 'public.profiles'::regclass`);
  try {
    const data = await getSiteTotals(db);
    assert.equal(data.podcasts, 2800000);
    assert.equal(data.profiles, 25000);
  } finally {
    await db.execute(sql`analyze podcasts`);
    await db.execute(sql`analyze profiles`);
  }
});

test("top questions carry their upvotes, show and nominee", async () => {
  const result = await listTopQuestions(await getDemoDb(), { limit: 10 });
  const questions = topicRows.filter((t) => t.type === "question" && t.source !== "ai" && t.podcast_id && t.speaker_x_handle);
  assert.ok(result.length > 0 && result.length <= questions.length);
  for (const q of result) {
    assert.equal(q.votes, topicVoteRows.filter((v) => v.topic_id === q.id).length);
    assert.ok(q.podcast.slug && q.nominee.id);
  }
});

test("live counts for exactly the asked ids", async () => {
  const handle = await db();
  const nominations = await countNominations(handle, [
    { podcastId: topPodcastId, nomineeProfileId: topNomineeId },
    { podcastId: freshPodcastId, nomineeProfileId: freshNomineeId },
  ]);
  assert.equal(nominations.get(topPair)?.votes, topRows.length + (topPair === freshPair ? 2 : 0));
  assert.equal(nominations.get(freshPair)?.votes7d, 2);
  assert.equal(nominations.size, 2);
  const shows = await countPodcasts(handle, [topPodcastId]);
  assert.equal(shows.get(topPodcastId)?.votes, signatures.filter((s) => s.podcast_id === topPodcastId).length + (topPodcastId === freshPodcastId ? 2 : 0));
  const speakers = await countSpeakers(handle, [freshNomineeId]);
  assert.ok((speakers.get(freshNomineeId)?.votes30d ?? 0) >= 2);
  const topicIds = topicRows.map((t) => String(t.id));
  const upvotes = await countTopicVotes(handle, topicIds);
  for (const id of topicIds) assert.equal(upvotes.get(id) ?? 0, topicVoteRows.filter((v) => v.topic_id === id).length);
  const none = await countNominations(handle, []);
  assert.equal(none.size, 0);
});

test("a nomination's ticker: named rows, newest first", async () => {
  const handle = await db();
  const result = await listNominationActivity(handle, { requests: [{ podcastId: freshPodcastId, nomineeProfileId: freshNomineeId }] });
  const rows = result.get(freshPair)!;
  assert.ok(rows.length >= 2);
  assert.ok(rows.every((r) => r.actorName && Date.parse(r.createdAt) > 0));
});

test("the landing's activity, posts and highlights", async () => {
  const handle = await db();
  const activity = await listSiteActivity(handle, { limit: 50 });
  assert.ok(activity.rows.some((row) => row.kind === "vote"));
  assert.ok(activity.rows.every((row) => row.podcast?.slug && row.actor.username !== "dlogosxyz"), "named shows, never the team's account");
  const latest = await listLatestPosts(handle, { limit: 3 });
  const published = posts.filter((p) => p.status === "published");
  assert.equal(latest.length, Math.min(3, published.length));
  const highlight = await getNominationHighlights(handle, { podcastId: topPodcastId, nomineeProfileId: topNomineeId, xHandle: String(topRows[0].x_handle ?? "") });
  const commented = topRows.filter((s) => String(s.comment ?? "").trim()).length;
  assert.equal(highlight.comments.length, Math.min(6, commented));
});

test("the top-ranked show's newest dated episode, in one statement (the saved episode page's pick)", async () => {
  const handle = await db();
  const ranked = await rankPodcasts(handle, { sort: "votes", limit: 5 });
  const dated = (FIXTURES.episodes as Row[]).filter((e) => e.date_published);
  const show = ranked.find((p) => p.slug && dated.some((e) => e.podcast_id === p.id));
  const expected = show
    ? dated
        .filter((e) => e.podcast_id === show.id)
        .sort((a, b) => Date.parse(String(b.date_published)) - Date.parse(String(a.date_published)) || String(a.id).localeCompare(String(b.id)))[0]
    : null;
  const result = await getTopShowNewestEpisode(handle, { sort: "votes", limit: 5 });
  assert.deepEqual(result, show && expected ? { podcastSlug: show.slug, slug: expected.slug } : null);
  assert.ok(result, "the demo's ranking has a show with a dated episode");
});

test("the speaker total is the planner's estimate once profiles is analyzed, close to the exact count", async () => {
  const db = await getDemoDb();
  // Production's shape: reserved people are created `kol` (395 of 400), plus 50 registered KOLs, among fans.
  // Independence (a + b − ab) would count the reserved KOLs twice; max(a, b) misses only the 5 non-KOL reserved.
  await db.execute(sql`
    insert into profiles (slug, email, profile_type, node_type)
    select 'est-' || g, 'est-' || g || '@example.test',
      case when g <= 400 then 'reserved' else 'user' end,
      case when g <= 395 or (g > 400 and g <= 450) then 'kol' else 'fan' end
    from generate_series(1, 4675) g`);
  try {
    const [{ n: expected }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(profilesTable)
      .where(sql`${profilesTable.profileType} = 'reserved' or ${profilesTable.nodeType} = 'kol'`);
    // Never analyzed (an earlier test analyzed it): no statistics, so the exact fallback.
    await db.execute(sql`delete from pg_statistic where starelid = 'public.profiles'::regclass`);
    await db.execute(sql`update pg_class set reltuples = -1 where oid = 'public.profiles'::regclass`);
    assert.equal((await getSiteTotals(db)).speakers, expected, "exact without statistics, through the fallback");
    await db.execute(sql`analyze profiles`);
    const close = (n: number) => Math.abs(n - expected) / expected < 0.02;
    const viaMcv = (await getSiteTotals(db)).speakers;
    assert.ok(close(viaMcv), `MCV estimate ${viaMcv} vs exact ${expected}`);
    // One most common value per column: 'reserved' and 'kol' fall to the non-MCV rule.
    await db.execute(sql`alter table profiles alter column profile_type set statistics 1, alter column node_type set statistics 1`);
    await db.execute(sql`analyze profiles`);
    const { rows: stats } = (await db.execute(
      sql`select attname from pg_stats where schemaname = 'public' and tablename = 'profiles' and attname in ('profile_type', 'node_type') and cardinality(most_common_freqs) = 1`,
    )) as unknown as { rows: { attname: string }[] };
    assert.equal(stats.length, 2, "each column keeps one most common value");
    const viaRest = (await getSiteTotals(db)).speakers;
    assert.ok(close(viaRest), `non-MCV estimate ${viaRest} vs exact ${expected}`);
    // Statistics, not the table: the estimate never scans.
    await db.execute(sql`update pg_class set reltuples = reltuples * 100 where oid = 'public.profiles'::regclass`);
    assert.ok((await getSiteTotals(db)).speakers > expected * 50);
  } finally {
    await db.execute(sql`alter table profiles alter column profile_type set statistics -1, alter column node_type set statistics -1`);
    await db.execute(sql`delete from profiles where slug like 'est-%'`);
    await db.execute(sql`analyze profiles`);
  }
});
