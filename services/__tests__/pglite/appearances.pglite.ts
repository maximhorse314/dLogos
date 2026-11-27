// services/podcastIndex's public appearance rule (P5) against real SQL (demo mode's PGlite).
// `npm run test:pglite`. What counts: a resolved, confident link in an appearance role (or a host on
// someone else's show), two minutes spoken or credited by the title or description. Each test makes its
// own shows and people.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { appConfigs, episodeSpeakers, episodes, podcastHosts, podcasts, profiles } from "@/db/schema";
import { latestAppearancePerPair, listProfileAppearances } from "@/services/podcastIndex";
import { PODCAST_INDEX_SETTINGS_KEY } from "@/schemas/podcast-index";
import { NODE_TYPE_KOL } from "@/constants";
import { PROFILE_PAGE_LIMITS as L } from "@/lib/profile/pageLimits";
import { resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { getProfileGate } from "@/services/profiles";
import { speakerViewByDefault } from "@/services/profiles/layout";
import { getProfilePageContent } from "@/services/profiles/page";

let seq = 0;
const tag = () => `pi-ap-${process.pid}-${++seq}`;
const DAY = 86_400_000;
const at = (daysAgo: number) => new Date(Date.UTC(2031, 0, 31) - daysAgo * DAY).toISOString();

async function show(episodeCount: number) {
  const db = await getDemoDb();
  const slug = tag();
  const [s] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id, slug: podcasts.slug });
  const eps = await db
    .insert(episodes)
    .values(Array.from({ length: episodeCount }, (_, i) => ({ podcastId: s.id, guid: `g-${slug}-${i}`, slug: `${slug}-${i}`, title: `Episode ${i}`, datePublished: at(i) })))
    .returning({ id: episodes.id, slug: episodes.slug });
  return { id: s.id, slug: s.slug, episodes: eps };
}

async function person(first: string) {
  const db = await getDemoDb();
  const [p] = await db
    .insert(profiles)
    .values({ firstName: first, lastName: tag(), slug: `${first}-${tag()}`.toLowerCase(), profileType: "reserved" } as typeof profiles.$inferInsert)
    .returning({ id: profiles.id, slug: profiles.slug });
  return p;
}

type Row = Partial<typeof episodeSpeakers.$inferInsert> & { episodeId: string; podcastId: string; profileId: string | null };
async function spoke(row: Row) {
  const db = await getDemoDb();
  await db.insert(episodeSpeakers).values({
    label: `S${++seq}`,
    name: "Someone",
    nameNorm: `someone ${seq}`,
    nameSource: "transcript",
    role: "guest",
    resolution: "resolved",
    confidence: 0.95,
    speakingMs: 600_000,
    publishedAt: null,
    ...row,
  } as typeof episodeSpeakers.$inferInsert);
}

const profileIdsOf = (rows: Awaited<ReturnType<typeof listProfileAppearances>>) => rows.map((r) => r.episode.slug);

test("public appearance roles count", async () => {
  const db = await getDemoDb();
  const s = await show(2);
  const p = await person("ada");
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id, role: "guest" });
  await spoke({ episodeId: s.episodes[1].id, podcastId: s.id, profileId: p.id, role: "panelist" });
  const rows = await listProfileAppearances(db, { profileId: p.id, limit: 10 });
  assert.deepEqual(profileIdsOf(rows), [s.episodes[0].slug, s.episodes[1].slug]);
  assert.deepEqual(rows.map((r) => r.role), ["guest", "panelist"]);
});

test("host on own show is not an appearance; guest-hosting is", async () => {
  const db = await getDemoDb();
  const own = await show(1);
  const other = await show(1);
  const h = await person("hal");
  await db.insert(podcastHosts).values({ podcastId: own.id, profileId: h.id });
  await spoke({ episodeId: own.episodes[0].id, podcastId: own.id, profileId: h.id, role: "host" });
  await spoke({ episodeId: other.episodes[0].id, podcastId: other.id, profileId: h.id, role: "host" });
  const rows = await listProfileAppearances(db, { profileId: h.id, limit: 10 });
  assert.deepEqual(profileIdsOf(rows), [other.episodes[0].slug]);
  assert.equal(rows[0].guestHost, true);
});

test("a show's registered host is never an appearance there, whatever the role says", async () => {
  const db = await getDemoDb();
  const own = await show(2);
  const h = await person("lux");
  await db.insert(podcastHosts).values({ podcastId: own.id, profileId: h.id });
  await spoke({ episodeId: own.episodes[0].id, podcastId: own.id, profileId: h.id, role: "moderator" });
  await spoke({ episodeId: own.episodes[1].id, podcastId: own.id, profileId: h.id, role: "guest" });
  assert.deepEqual(await listProfileAppearances(db, { profileId: h.id, limit: 10 }), []);
  assert.deepEqual(await db.select().from(latestAppearancePerPair(db, { podcastId: own.id })), []);
});

test("the 2-minute floor, unless credited by title or description", async () => {
  const db = await getDemoDb();
  const s = await show(3);
  const p = await person("bo");
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id, speakingMs: 90_000 });
  await spoke({ episodeId: s.episodes[1].id, podcastId: s.id, profileId: p.id, label: null, speakingMs: null, nameSource: "title" });
  await spoke({ episodeId: s.episodes[2].id, podcastId: s.id, profileId: p.id, label: null, speakingMs: null, nameSource: "manual" });
  assert.deepEqual(profileIdsOf(await listProfileAppearances(db, { profileId: p.id, limit: 10 })), [s.episodes[1].slug]);
});

test("below publicMinConfidence is not public", async () => {
  const db = await getDemoDb();
  const s = await show(2);
  const p = await person("cy");
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id, confidence: 0.85 });
  await spoke({ episodeId: s.episodes[1].id, podcastId: s.id, profileId: p.id, resolution: "needs_review" });
  assert.deepEqual(await listProfileAppearances(db, { profileId: p.id, limit: 10 }), []);

  const before = await db.select({ value: appConfigs.value }).from(appConfigs).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
  const value = JSON.stringify({ ...(before[0] ? JSON.parse(before[0].value) : {}), speakers: { publicMinConfidence: 0.8 } });
  await db.insert(appConfigs).values({ key: PODCAST_INDEX_SETTINGS_KEY, value }).onConflictDoUpdate({ target: appConfigs.key, set: { value } });
  try {
    assert.deepEqual(profileIdsOf(await listProfileAppearances(db, { profileId: p.id, limit: 10 })), [s.episodes[0].slug]);
  } finally {
    if (before[0]) await db.update(appConfigs).set({ value: before[0].value }).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
    else await db.delete(appConfigs).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
  }
});

test("latest per pair", async () => {
  const db = await getDemoDb();
  const s = await show(3);
  const p = await person("di");
  await spoke({ episodeId: s.episodes[2].id, podcastId: s.id, profileId: p.id, publishedAt: at(2) });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id, publishedAt: at(0) });
  const rows = await db.select().from(latestAppearancePerPair(db, { profileId: p.id }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].episodeSlug, s.episodes[0].slug);
  assert.equal(rows[0].podcastSlug, s.slug);
  assert.equal(rows[0].podcastId, s.id);
  assert.equal(rows[0].profileId, p.id);
});

test("an undated appearance sorts after the dated ones", async () => {
  const db = await getDemoDb();
  const s = await show(2);
  const p = await person("ed");
  await db.update(episodes).set({ datePublished: null }).where(eq(episodes.id, s.episodes[1].id));
  await spoke({ episodeId: s.episodes[1].id, podcastId: s.id, profileId: p.id });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id });
  const rows = await listProfileAppearances(db, { profileId: p.id, limit: 10 });
  assert.deepEqual(profileIdsOf(rows), [s.episodes[0].slug, s.episodes[1].slug]);
  assert.equal(rows[1].episode.publishedAt, null);
  const [latest] = await db.select().from(latestAppearancePerPair(db, { profileId: p.id }));
  assert.equal(latest.episodeSlug, s.episodes[0].slug);
});

test("newest first, limit, and who else was on", async () => {
  const db = await getDemoDb();
  const s = await show(3);
  const p = await person("fay");
  const co = await person("gus");
  const host = await person("ivy");
  await db.insert(podcastHosts).values({ podcastId: s.id, profileId: host.id });
  for (const e of s.episodes) await spoke({ episodeId: e.id, podcastId: s.id, profileId: p.id, speakingMs: 2_520_000 });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: co.id, name: "Gus Co" });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: host.id, name: "Ivy Host", role: "host" });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: null, name: "Unlinked", resolution: "unmatched" });
  const rows = await listProfileAppearances(db, { profileId: p.id, limit: 2 });
  assert.deepEqual(profileIdsOf(rows), [s.episodes[0].slug, s.episodes[1].slug]);
  assert.equal(rows[0].minutes, 42);
  assert.equal(rows[0].podcast.slug, s.slug);
  assert.deepEqual(rows[0].with, [{ name: "Ivy Host", slug: host.slug }, { name: "Gus Co", slug: co.slug }]);
  assert.deepEqual(rows[1].with, []);
});

const LIMITS = { activity: L.activity, topFans: L.topFans, voices: L.voices, favorites: L.favorites, nominationFavorites: L.nominationFavorites, episodeShelf: L.episodeShelf, appearances: L.appearances };

test("the speaker page's content statement carries Recent Appearances, and none when the section is hidden", async () => {
  const db = await getDemoDb();
  const s = await show(1);
  const p = await person("jo");
  await db.update(profiles).set({ nodeType: NODE_TYPE_KOL }).where(eq(profiles.id, p.id));
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id });
  const shown = await getProfilePageContent(db, { slug: p.slug!, view: null, limits: LIMITS });
  assert.deepEqual(shown.speaker.appearances.map((a) => a.episode.slug), [s.episodes[0].slug]);
  assert.deepEqual(shown.speaker.appearances, await listProfileAppearances(db, { profileId: p.id, limit: L.appearances }), "the part is the runner's answer");

  await db.update(profiles).set({ pageConfig: { sections: [{ id: "appearances", visible: false }] } as never }).where(eq(profiles.id, p.id));
  assert.deepEqual((await getProfilePageContent(db, { slug: p.slug!, view: null, limits: LIMITS })).speaker.appearances, []);
});

test("a stored fan who has appeared on a show gets the speaker view by default; an admin override still wins", async () => {
  const db = await getDemoDb();
  const s = await show(1);
  const p = await person("kit");
  await db.update(profiles).set({ nodeType: "fan", xFollowerCount: 3 }).where(eq(profiles.id, p.id));
  const view = async () => {
    const gate = (await getProfileGate(db, { slug: p.slug! }))!;
    const [row] = ((await db.execute(sql`select ${speakerViewByDefault(p.slug!)} as "speaker"`)) as unknown as { rows: { speaker: boolean }[] }).rows;
    return { statement: row.speaker, model: resolveProfileViewKind(gate, null) === NODE_TYPE_KOL };
  };
  assert.deepEqual(await view(), { statement: false, model: false });
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id });
  assert.deepEqual(await view(), { statement: true, model: true });
  await db.update(profiles).set({ pageConfig: { view_override: "fan" } as never }).where(eq(profiles.id, p.id));
  assert.deepEqual(await view(), { statement: false, model: false });
});

test("demo mode: Carmack's JRE appearance is on JRE's board and on his Recent Appearances", async () => {
  const { IDS } = await import("@/mocks/demo/fixtures/ids");
  const { EPISODE_SLUG } = await import("@/mocks/demo/fixtures/episodes");
  const { listPodcastNominations, nominationBadge } = await import("@/services/nominations");
  const db = await getDemoDb();
  const board = await listPodcastNominations(db, { podcastId: IDS.podcastJre });
  const carmack = board.rows.find((r) => r.nominee.id === IDS.profCarmack)!;
  assert.equal(carmack.appearance?.episodeSlug, EPISODE_SLUG);
  assert.equal(nominationBadge(carmack)?.kind, "appeared", "the episode came out after the first vote");
  assert.deepEqual((await listProfileAppearances(db, { profileId: IDS.profCarmack, limit: 10 })).map((a) => a.episode.slug), [EPISODE_SLUG]);
  assert.deepEqual(await listProfileAppearances(db, { profileId: IDS.profRogan, limit: 10 }), [], "Joe Rogan hosting his own show is not an appearance");
});

test("the speaker share card follows the same view rule: a fan who has appeared gets a speaker card", async () => {
  const { resolvePage } = await import("@/services/shareCards/resolve");
  const db = await getDemoDb();
  const s = await show(1);
  const p = await person("max");
  await db.update(profiles).set({ nodeType: "fan", xFollowerCount: 3 }).where(eq(profiles.id, p.id));
  assert.equal(await resolvePage(db, { page: "speaker", ids: { person: p.slug! } }), null, "a fan has no speaker card");
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id });
  assert.equal((await resolvePage(db, { page: "speaker", ids: { person: p.slug! } }))?.person?.slug, p.slug);
});

test("a malformed publicMinConfidence falls back to the default instead of failing the page's read", async () => {
  const db = await getDemoDb();
  const s = await show(1);
  const p = await person("ned");
  await spoke({ episodeId: s.episodes[0].id, podcastId: s.id, profileId: p.id, confidence: 0.95 });
  const before = await db.select({ value: appConfigs.value }).from(appConfigs).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
  const value = JSON.stringify({ ...(before[0] ? JSON.parse(before[0].value) : {}), speakers: { publicMinConfidence: "high" } });
  await db.insert(appConfigs).values({ key: PODCAST_INDEX_SETTINGS_KEY, value }).onConflictDoUpdate({ target: appConfigs.key, set: { value } });
  try {
    assert.deepEqual(profileIdsOf(await listProfileAppearances(db, { profileId: p.id, limit: 10 })), [s.episodes[0].slug], "0.95 passes the default 0.9");
    assert.ok(await getProfileGate(db, { slug: p.slug! }), "the gate still answers");
  } finally {
    if (before[0]) await db.update(appConfigs).set({ value: before[0].value }).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
    else await db.delete(appConfigs).where(eq(appConfigs.key, PODCAST_INDEX_SETTINGS_KEY));
  }
});
