// `getPodcastPageBundle` (the `get_podcast_page_bundle` port) and `listPodcastCardsBySlug`
// against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodes, nominationSignatures, podcastEmbeddedMedia, podcasts, profiles, topics } from "@/db/schema";
import { getPodcastPageBundle, listPodcastCardsBySlug, listPodcastTopFans } from "@/services/podcasts";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const podcastRows = FIXTURES.podcasts as Row[];
const topicRows = FIXTURES.topics as Row[];
const voteRows = FIXTURES.topic_votes as Row[];
const episodeRows = FIXTURES.episodes as Row[];
const mediaRows = FIXTURES.podcast_embedded_media as Row[];

// The show with the most signatures, nominees and topics among those on the default page_config (JRE;
// the pledge showcase's show carries its own config).
const plainShows = podcastRows.filter((p) => p.page_config == null);
const votesOn = (p: Row) => signatures.filter((s) => s.podcast_id === p.id).length;
const show = plainShows.find((p) => votesOn(p) === Math.max(...plainShows.map(votesOn)))!;
const podcastId = String(show.id);
const slug = String(show.slug);
const showSignatures = signatures.filter((s) => s.podcast_id === podcastId);
const showTopics = topicRows.filter((t) => t.podcast_id === podcastId);
const ms = (v: unknown) => new Date(String(v)).getTime();
const cardIdentity = (s: string) => {
  const row = podcastRows.find((p) => p.slug === s)!;
  return { imageUrl: (row.image_url as string | null) ?? null, host: (row.host as string | null) ?? null };
};
const byName = (a: unknown, b: unknown) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

async function bundleOf(s: string, limits?: Record<string, number>) {
  const result = await getPodcastPageBundle(await getDemoDb(), { slug: s, limits });
  return result;
}

test("every row the bundle joins is loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: nominationSignatures.id }).from(nominationSignatures).where(eq(nominationSignatures.podcastId, podcastId))).length, showSignatures.length);
  const people = Array.from(new Set(showSignatures.flatMap((s) => [s.nominee_profile_id, s.signer_id]).filter(Boolean).map(String)));
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.id, people))).length, people.length);
  assert.equal((await db.select({ id: topics.id }).from(topics).where(eq(topics.podcastId, podcastId))).length, showTopics.length);
  assert.equal((await db.select({ id: episodes.id }).from(episodes).where(eq(episodes.podcastId, podcastId))).length, episodeRows.filter((e) => e.podcast_id === podcastId).length);
  assert.equal((await db.select({ id: podcastEmbeddedMedia.id }).from(podcastEmbeddedMedia).where(eq(podcastEmbeddedMedia.podcastId, podcastId))).length, mediaRows.filter((m) => m.podcast_id === podcastId).length);
});

test("an unknown slug is null", async () => {
  assert.equal(await bundleOf("no-such-podcast"), null);
});

test("default page_config: the podcast row, counts, nominations and episodes; hidden sections absent", async () => {
  const b = (await bundleOf(slug))!;
  assert.equal(show.page_config, null);
  assert.equal(b.podcast.id, podcastId);
  assert.equal(b.podcast.slug, slug);
  assert.equal(b.podcast.name, show.name);
  const nominees = new Set(showSignatures.map((s) => s.nominee_profile_id));
  assert.deepEqual(b.field_counts, [{ field: null, nomination_count: nominees.size }]);
  assert.equal(b.nomination_signatures_count, showSignatures.length);
  assert.equal(b.topics_count, showTopics.length);
  assert.deepEqual(b.limits, { nominations: 12, topics: 5, media: 12, episodes: 12, hero_topics: 3 });
  assert.deepEqual(b.hero_flags, {
    show_stats: true,
    show_stat_nominations: true,
    show_stat_votes: true,
    show_stat_questions: false,
    show_activity_feed: true,
    show_topics_questions: false,
  });
  for (const key of ["topics", "total_topics", "media", "total_media", "top_fans", "hero_topics"]) assert.equal(key in b, false, key);

  assert.equal(b.total_nominees, nominees.size);
  const expectedOrder = Array.from(nominees).sort((a, c) => showSignatures.filter((s) => s.nominee_profile_id === c).length - showSignatures.filter((s) => s.nominee_profile_id === a).length);
  assert.deepEqual(b.nominations?.map((n) => n.nominee_profile_id), expectedOrder);
  for (const n of b.nominations ?? []) {
    const own = showSignatures.filter((s) => s.nominee_profile_id === n.nominee_profile_id).sort((x, y) => ms(y.created_at) - ms(x.created_at));
    assert.equal(n.total_count, own.length);
    assert.equal(n.period_count, own.length);
    assert.deepEqual(n.signatures.map((s) => s.id), own.slice(0, 4).map((s) => s.id));
    for (const s of n.signatures) {
      const source = own.find((o) => o.id === s.id)!;
      assert.equal(s.first_name, source.is_public ? source.first_name : null);
      assert.equal(s.signer === null, !(source.is_public && source.signer_id));
      if (s.signer) assert.equal(s.signer.id, source.signer_id);
    }
  }
  assert.ok(b.nominations?.some((n) => n.signatures.some((s) => s.is_public === false)), "a private signature is redacted in the slice");

  const showEpisodes = episodeRows.filter((e) => e.podcast_id === podcastId);
  assert.equal(b.total_episodes, showEpisodes.length);
  assert.deepEqual(b.episodes?.map((e) => e.id), showEpisodes.map((e) => e.id));
});

test("zero limits keep the totals and return no rows", async () => {
  const b = (await bundleOf(slug, { nominations: 0, topics: 0, media: 0, episodes: 0, hero_topics: 0 }))!;
  assert.deepEqual(b.nominations, []);
  assert.equal(b.total_nominees, new Set(showSignatures.map((s) => s.nominee_profile_id)).size);
  assert.deepEqual(b.episodes, []);
  assert.equal(b.podcast.slug, slug);
});

test("every section on: topics, hero topics, media with submitter, top fans", async () => {
  const db = await getDemoDb();
  const pageConfig = {
    sections: [
      { id: "topics_questions", visible: true },
      { id: "community_highlights", visible: true },
      { id: "top_fans", visible: true },
      { id: "guest_suggestions", visible: false },
    ],
    hero: { show_topics_questions: true, show_stat_questions: true },
  };
  await db.update(podcasts).set({ pageConfig }).where(eq(podcasts.id, podcastId));
  const shown = mediaRows.find((m) => m.podcast_id === podcastId)!;
  const submitter = String(showSignatures.find((s) => s.signer_id)!.signer_id);
  await db.update(podcastEmbeddedMedia).set({ showOnPodcast: true, creatorId: submitter }).where(eq(podcastEmbeddedMedia.id, String(shown.id)));

  const b = (await bundleOf(slug))!;
  assert.equal("nominations" in b, false);
  assert.equal(b.hero_flags.show_stat_questions, true);

  const votes = (t: Row) => voteRows.filter((v) => v.topic_id === t.id).length;
  const order = (rows: Row[]) =>
    [...rows]
      .sort((a, c) => votes(c) - votes(a) || ms(c.created_at) - ms(a.created_at) || Number(c.source !== "ai") - Number(a.source !== "ai") || byName(a.id, c.id))
      .map((t) => t.id);
  assert.deepEqual(b.topics?.map((t) => t.id), order(showTopics).slice(0, 5));
  assert.equal(b.total_topics, showTopics.length);
  assert.equal(b.total_statements, showTopics.filter((t) => t.type === "statement").length);
  assert.equal(b.total_questions, showTopics.filter((t) => t.type === "question").length);
  assert.ok(b.topics?.every((t) => t.has_voted === false));
  assert.deepEqual(b.hero_topics?.map((t) => t.id), order(showTopics.filter((t) => t.source !== "ai")).slice(0, 3));

  assert.equal(b.total_media, 1);
  assert.equal(b.media?.[0].id, shown.id);
  assert.equal(b.media?.[0].submitter?.id, submitter);

  const points = new Map<string, number>();
  // Public signatures only: the board names its fans, so a private backer never places or scores.
  for (const s of showSignatures) if (s.signer_id && s.is_public === true) points.set(String(s.signer_id), (points.get(String(s.signer_id)) ?? 0) + 1);
  const fans = Array.from(points.entries()).sort((a, c) => c[1] - a[1] || byName(a[0], c[0])).slice(0, 10);
  assert.deepEqual(b.top_fans?.map((f) => [f.signer_id, f.points]), fans);
  assert.ok(b.top_fans?.every((f) => f.first_name));
});

test("listPodcastCardsBySlug: artwork, host, distinct nominees and every signature per show, private ones included; 0 without signatures", async () => {
  const quiet = podcastRows.find((p) => !signatures.some((s) => s.podcast_id === p.id))!;
  const result = await listPodcastCardsBySlug(await getDemoDb(), { slugs: [slug, String(quiet.slug), "no-such-podcast"] });
  assert.deepEqual(result, {
    [slug]: { ...cardIdentity(slug), nominees: new Set(showSignatures.map((s) => s.nominee_profile_id)).size, votes: showSignatures.length },
    [String(quiet.slug)]: { ...cardIdentity(String(quiet.slug)), nominees: 0, votes: 0 },
  });
  assert.deepEqual(await listPodcastCardsBySlug(await getDemoDb(), { slugs: [] }), {});
});

test("listPodcastTopFans is the bundle's Featured Fans board", async () => {
  const db = await getDemoDb();
  const bundle = await getPodcastPageBundle(db, { slug, limits: { nominations: 0 } });
  const board = await listPodcastTopFans(db, { podcastId });
  assert.ok(board.length > 0, "the show has public signers");
  if (bundle?.top_fans) assert.deepEqual(board, bundle.top_fans);
  assert.ok(board.every((f, i, all) => i === 0 || all[i - 1].points >= f.points));
});

test("the episode list carries a blurb of the stored notes, never the whole description", async () => {
  const db = await getDemoDb();
  const slug = `bundle-blurb-${process.pid}`;
  const [show] = await db.insert(podcasts).values({ name: "Blurb show", slug }).returning({ id: podcasts.id });
  const notes = `${"word ".repeat(1000)}end`;
  await db.insert(episodes).values({ podcastId: show.id, guid: `${slug}-1`, slug: `${slug}-1`, title: "Long notes", description: notes, datePublished: new Date().toISOString() });
  const b = (await getPodcastPageBundle(db, { slug, limits: { episodes: 5 } }))!;
  const description = b.episodes?.[0]?.description ?? "";
  assert.ok(description.length <= 301, `a list blurb, got ${description.length} characters`);
  assert.ok(description.endsWith("…"));
});
