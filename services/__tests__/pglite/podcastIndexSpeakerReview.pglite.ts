// services/podcastIndex's /admin review and host suggestions against real SQL (demo mode's PGlite).
// `npm run test:pglite`. Carries the dropped podcast_index_host_suggestions (five checked episodes,
// 60%, five minutes, not already a host) and the review decisions the old supabase-js service made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeSpeakers, episodes, podcastHosts, podcasts, profileAliases, profiles, speakerIdentifyQueue } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  acceptHostSuggestion,
  createFromReviewIdentity,
  linkReviewGroup,
  listHostSuggestions,
  listIdentityReview,
  listSpeakerReview,
  markReviewGroup,
  resolveReviewProfile,
  sendReviewGroupToIdentify,
} from "@/services/podcastIndex";

let seq = 0;
const tag = () => `pi-rv-${process.pid}-${++seq}`;

async function newShow(nEpisodes: number) {
  const db = await getDemoDb();
  const slug = tag();
  const [show] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug }).returning({ id: podcasts.id, name: podcasts.name });
  if (nEpisodes === 0) return { podcastId: show.id, name: show.name, episodeIds: [] as string[] };
  const eps = await db
    .insert(episodes)
    .values(
      Array.from({ length: nEpisodes }, (_, i) => ({
        podcastId: show.id,
        guid: `g-${slug}-${i}`,
        slug: `${slug}-${i}`,
        title: `E${i}`,
        datePublished: new Date(Date.UTC(2031, 0, 31) - i * 86_400_000).toISOString(),
      })),
    )
    .returning({ id: episodes.id });
  return { podcastId: show.id, name: show.name, episodeIds: eps.map((e) => e.id) };
}

async function person(first: string, last: string, over: Partial<typeof profiles.$inferInsert> = {}) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(profiles)
    .values({ firstName: first, lastName: last, slug: `${first}-${last}-${tag()}`.toLowerCase(), profileType: "reserved", nodeType: "kol", ...over } as typeof profiles.$inferInsert)
    .returning({ id: profiles.id, slug: profiles.slug });
  return row;
}

type SpeakerInsert = typeof episodeSpeakers.$inferInsert;
async function speaker(podcastId: string, episodeId: string, over: Partial<SpeakerInsert> & { name: string }) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(episodeSpeakers)
    .values({ episodeId, podcastId, nameNorm: over.name.toLowerCase(), nameSource: "transcript", resolution: "unmatched", ...over } as SpeakerInsert)
    .returning({ id: episodeSpeakers.id });
  return row.id;
}

test("the speaker queue: ambiguous rows with named candidates, unmatched names grouped by show, locked rows left out", async () => {
  const db = await getDemoDb();
  const { podcastId, name, episodeIds: [e1, e2, e3] } = await newShow(3);
  const a = await person("Cand", "One");
  const b = await person("Cand", "Two");
  const amb = await speaker(podcastId, e1, { label: "S0", name: "Cand X", resolution: "ambiguous", candidates: [{ profile_id: a.id, score: 0.8 }, { profile_id: b.id, score: 0.7 }], evidence: "I'm Cand" });
  const first = await speaker(podcastId, e1, { label: "S1", name: "Bart Ehrman" });
  const second = await speaker(podcastId, e2, { label: "S1", name: "Bart Ehrman", resolution: "not_found" });
  await speaker(podcastId, e3, { label: "S1", name: "Bart Ehrman", locked: true });
  await speaker(podcastId, e3, { label: "S2", name: "Resolved Person", resolution: "resolved" });

  const review = await listSpeakerReview(db);
  const ambiguous = review.ambiguous.find((r) => r.id === amb)!;
  assert.deepEqual(ambiguous.candidates.map((c) => [c.name, c.slug, c.score]), [["Cand One", a.slug, 0.8], ["Cand Two", b.slug, 0.7]]);
  assert.equal(ambiguous.podcast_name, name);
  assert.equal(ambiguous.episode_title, "E0");
  const groups = review.unmatched.filter((g) => g.podcast_id === podcastId);
  assert.deepEqual(groups.map((g) => [g.name, g.rows, g.episodes.map((e) => e.title).sort()]), [["Bart Ehrman", 2, ["E0", "E1"]]]);
  assert.ok([first, second].includes(groups[0].row_id), "a decision on the group names one of its rows");
});

test("a profile is named by id, slug or profile link, never by an X handle", async () => {
  const db = await getDemoDb();
  const p = await person("Ref", "Erence", { xHandle: `@ref_${tag().slice(-8).replace(/-/g, "")}` });
  const [withHandle] = await db.select({ xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, p.id));
  for (const ref of [p.id, p.slug, p.slug.toUpperCase(), `https://dlogos.xyz/profiles/${p.slug}`, `https://dlogos.xyz/profiles/${p.slug}/?tab=x`]) {
    assert.equal((await resolveReviewProfile(db, { ref }))?.id, p.id, ref);
  }
  assert.equal(await resolveReviewProfile(db, { ref: withHandle.xHandle! }), null);
  assert.equal(await resolveReviewProfile(db, { ref: "no-such-slug" }), null);
});

test("linking a group teaches a show alias and links every episode under the person's name", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [e1, e2] } = await newShow(2);
  const jamie = await person("Jamie", "Vernon");
  const r1 = await speaker(podcastId, e1, { label: "S2", name: "Jamie" });
  await speaker(podcastId, e2, { label: "S3", name: "Jamie" });

  assert.deepEqual(await linkReviewGroup(db, { rowId: r1, profile: jamie.slug }), { linked: 2, name: "Jamie Vernon" });
  const [alias] = await db.select({ alias: profileAliases.alias, aliasNorm: profileAliases.aliasNorm, kind: profileAliases.kind, source: profileAliases.source, podcastId: profileAliases.podcastId }).from(profileAliases).where(eq(profileAliases.profileId, jamie.id));
  assert.deepEqual(alias, { alias: "Jamie", aliasNorm: "jamie", kind: "first_name_on_show", source: "review", podcastId });
  const rows = await db.select({ profileId: episodeSpeakers.profileId, locked: episodeSpeakers.locked }).from(episodeSpeakers).where(eq(episodeSpeakers.podcastId, podcastId));
  assert.ok(rows.every((r) => r.profileId === jamie.id && r.locked));

  // Linked again (the alias exists): not an error, nothing left to link.
  assert.deepEqual(await linkReviewGroup(db, { rowId: r1, profile: jamie.id }), { linked: 0, name: "Jamie Vernon" });
  await assert.rejects(linkReviewGroup(db, { rowId: r1, profile: "@jamie" }), (e) => isAppError(e) && e.code === "speaker_profile_not_found");
  await assert.rejects(linkReviewGroup(db, { rowId: "00000000-0000-4000-8000-00000000dead", profile: jamie.id }), (e) => isAppError(e) && e.code === "speaker_row_not_found");
});

test("sending a name to identification resets its queue row and makes its open rows wait", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [e1, e2, e3] } = await newShow(3);
  const r1 = await speaker(podcastId, e1, { label: "S1", name: "John Smith", descriptor: "former CIA officer" });
  await speaker(podcastId, e2, { label: "S1", name: "John Smith", resolution: "needs_review" });
  await speaker(podcastId, e3, { label: "S1", name: "John Smith", locked: true });
  await db.insert(speakerIdentifyQueue).values({ podcastId, nameNorm: "john smith", name: "John Smith", lane: "backfill", status: "done", outcome: "not_found", attempts: 2, error: "old" });

  assert.equal(await sendReviewGroupToIdentify(db, { rowId: r1 }), 2);
  const [q] = await db.select({ lane: speakerIdentifyQueue.lane, status: speakerIdentifyQueue.status, attempts: speakerIdentifyQueue.attempts, outcome: speakerIdentifyQueue.outcome, error: speakerIdentifyQueue.error, descriptor: speakerIdentifyQueue.descriptor, episodeId: speakerIdentifyQueue.episodeId }).from(speakerIdentifyQueue).where(eq(speakerIdentifyQueue.podcastId, podcastId));
  assert.deepEqual(q, { lane: "on_demand", status: "queued", attempts: 0, outcome: null, error: null, descriptor: "former CIA officer", episodeId: e1 });
  const rows = await db.select({ resolution: episodeSpeakers.resolution, locked: episodeSpeakers.locked }).from(episodeSpeakers).where(eq(episodeSpeakers.podcastId, podcastId)).orderBy(episodeSpeakers.locked);
  assert.deepEqual(rows.map((r) => r.resolution), ["identifying", "identifying", "unmatched"]);

  const { podcastId: p2, episodeIds: [f1] } = await newShow(1);
  const fresh = await speaker(p2, f1, { label: "S1", name: "New Name" });
  assert.equal(await sendReviewGroupToIdentify(db, { rowId: fresh }), 1, "a name with no queue row gets one");
});

test("not a person unnames and locks the group; ignore only locks it", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [e1, e2] } = await newShow(2);
  const p = await person("Ad", "Read");
  const ad = await speaker(podcastId, e1, { label: "S4", name: "Ad Read", profileId: p.id, resolution: "ambiguous" });
  await speaker(podcastId, e2, { label: "S4", name: "Ad Read" });
  const other = await speaker(podcastId, e2, { label: "S5", name: "Skip Me" });

  assert.equal(await markReviewGroup(db, { rowId: ad, mark: "not_a_person" }), 2);
  assert.equal(await markReviewGroup(db, { rowId: other, mark: "ignore" }), 1);
  const rows = await db.select({ name: episodeSpeakers.name, resolution: episodeSpeakers.resolution, profileId: episodeSpeakers.profileId, locked: episodeSpeakers.locked }).from(episodeSpeakers).where(eq(episodeSpeakers.podcastId, podcastId)).orderBy(episodeSpeakers.name, episodeSpeakers.resolution);
  assert.deepEqual(rows, [
    { name: "Ad Read", resolution: "unnamed", profileId: null, locked: true },
    { name: "Ad Read", resolution: "unnamed", profileId: null, locked: true },
    { name: "Skip Me", resolution: "unmatched", profileId: null, locked: true },
  ]);
  assert.equal(await markReviewGroup(db, { rowId: ad, mark: "ignore" }), 0, "a settled group is not settled twice");
});

test("identities: one group per show and name with the web person and the profiles sharing the name; create links the group", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [e1, e2] } = await newShow(2);
  const t = tag().replace(/[^a-z0-9]/g, "").slice(-10);
  const existing = await person("John", "Smith");
  const theOne = await person("John", "Smith", { xHandle: `@js${t}` });
  const webPerson = { name: "John Smith", headline: "Former CIA officer", person_key: "k1", profiles: [{ platform: "x", url: `https://x.com/js${t}` }] };
  const identity = { person: webPerson, query: "john smith", provider: "gemini", existing_profile_ids: [existing.id] };
  const r1 = await speaker(podcastId, e1, { label: "S1", name: "John Smith", resolution: "needs_review", identity });
  await speaker(podcastId, e2, { label: "S1", name: "John Smith", resolution: "needs_review", identity });
  const bare = await speaker(podcastId, e2, { label: "S2", name: "No Person", resolution: "needs_review" });

  const groups = (await listIdentityReview(db)).filter((g) => g.podcast_id === podcastId);
  const john = groups.find((g) => g.name === "John Smith")!;
  assert.equal(john.rows, 2);
  assert.deepEqual(john.person, { name: "John Smith", headline: "Former CIA officer", profiles: [{ platform: "x", url: `https://x.com/js${t}` }] });
  assert.deepEqual(john.existing.map((c) => [c.profile_id, c.name]), [[existing.id, "John Smith"]]);

  await assert.rejects(createFromReviewIdentity(db, { rowId: bare }), (e) => isAppError(e) && e.code === "speaker_no_identity");
  // The web person's X account is a profile we have: that is the person (no new profile, no network).
  assert.deepEqual(await createFromReviewIdentity(db, { rowId: r1 }), { linked: 2, name: "John Smith" });
  const linked = await db.select({ profileId: episodeSpeakers.profileId }).from(episodeSpeakers).where(and(eq(episodeSpeakers.podcastId, podcastId), eq(episodeSpeakers.nameNorm, "john smith")));
  assert.deepEqual(linked.map((r) => r.profileId), [theOne.id, theOne.id]);
});

test("host suggestions: a resolved voice over five minutes in 60% of at least five recent processed episodes, not already a host", async () => {
  const db = await getDemoDb();
  const show = await newShow(6);
  const cohost = await person("Co", "Host");
  const sometimes = await person("Some", "Times");
  const already = await person("Al", "Ready");
  await db.insert(podcastHosts).values({ podcastId: show.podcastId, profileId: already.id, position: 0 });
  for (const [i, ep] of Array.from(show.episodeIds.entries())) {
    if (i < 4) await speaker(show.podcastId, ep, { label: "S0", name: "Co Host", profileId: cohost.id, resolution: "resolved", speakingMs: 600_000 });
    if (i < 2) await speaker(show.podcastId, ep, { label: "S1", name: "Some Times", profileId: sometimes.id, resolution: "resolved", speakingMs: 600_000 });
    await speaker(show.podcastId, ep, { label: "S2", name: "Al Ready", profileId: already.id, resolution: "resolved", speakingMs: 600_000 });
    if (i === 5) await speaker(show.podcastId, ep, { label: "S3", name: "Short Voice", profileId: sometimes.id, resolution: "resolved", speakingMs: 60_000 });
  }
  const small = await newShow(4);
  for (const ep of small.episodeIds) await speaker(small.podcastId, ep, { label: "S0", name: "Co Host", profileId: cohost.id, resolution: "resolved", speakingMs: 600_000 });

  const all = await listHostSuggestions(db, { limit: 500 });
  const mine = all.filter((s) => s.podcast_id === show.podcastId || s.podcast_id === small.podcastId);
  assert.deepEqual(mine, [{ podcast_id: show.podcastId, podcast_name: show.name, profile_id: cohost.id, name: "Co Host", slug: cohost.slug, episodes_with: 4, episodes_checked: 6 }]);
});

test("accepting a host makes them the last host; accepting again is not an error", async () => {
  const db = await getDemoDb();
  const { podcastId, name } = await newShow(0);
  const first = await person("First", "Host");
  const added = await person("Added", "Host");
  await db.insert(podcastHosts).values({ podcastId, profileId: first.id, position: 0 });
  assert.deepEqual(await acceptHostSuggestion(db, { podcastId, profileId: added.id }), { name: "Added Host", show: name });
  assert.deepEqual(await acceptHostSuggestion(db, { podcastId, profileId: added.id }), { name: "Added Host", show: name });
  const hosts = await db.select({ profileId: podcastHosts.profileId, position: podcastHosts.position }).from(podcastHosts).where(eq(podcastHosts.podcastId, podcastId)).orderBy(podcastHosts.position);
  assert.deepEqual(hosts, [{ profileId: first.id, position: 0 }, { profileId: added.id, position: 1 }]);
  await assert.rejects(acceptHostSuggestion(db, { podcastId: "00000000-0000-4000-8000-00000000dead", profileId: added.id }), (e) => isAppError(e) && e.code === "not_found");
});

test("host suggestions look only at a show's 20 most recent processed episodes", async () => {
  const db = await getDemoDb();
  const show = await newShow(26);
  const recent = await person("Re", "Cent");
  const old = await person("Ol", "Der");
  for (const [i, ep] of Array.from(show.episodeIds.entries())) {
    if (i === 0) continue; // published, never processed: not checked
    if (i <= 12) await speaker(show.podcastId, ep, { label: "S0", name: "Re Cent", profileId: recent.id, resolution: "resolved", speakingMs: 600_000 });
    else if (i > 20) await speaker(show.podcastId, ep, { label: "S0", name: "Ol Der", profileId: old.id, resolution: "resolved", speakingMs: 600_000 });
    else await speaker(show.podcastId, ep, { label: "S0", name: "Some One", resolution: "unmatched" });
  }
  const mine = (await listHostSuggestions(db, { limit: 500 })).filter((s) => s.podcast_id === show.podcastId);
  assert.deepEqual(mine.map((s) => [s.name, s.episodes_with, s.episodes_checked]), [["Re Cent", 12, 20]]);
});
