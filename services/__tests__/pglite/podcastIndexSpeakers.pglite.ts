// services/podcastIndex's speaker writes, reads and identification queue against real SQL (demo
// mode's PGlite). `npm run test:pglite`. Carries what the dropped pgTAP checked for
// write_episode_speakers, link_speaker_group and claim_speaker_identification: the row count, the
// segment renames, the stamp, a vanished label, a locked row never overwritten, one profile per
// episode, the claim order and the attempt it spends. Each test makes its own show.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeSpeakers, episodeTranscriptSegments, episodes, podcastHosts, podcasts, profileAliases, profiles, speakerIdentifyQueue } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  claimSpeakerIdentification,
  failIdentification,
  findSpeakerProfilesByHandles,
  findSpeakerProfilesByName,
  findEpisodeByShowGuid,
  findSpeakerProfilesBySlugs,
  finishIdentification,
  getIdentifyContext,
  getSpeakerEpisode,
  linkSpeakerGroup,
  listEpisodeSpeakerRows,
  listGlobalAliases,
  listIdentifyGroupRows,
  listIdentifyStates,
  listPriorSpeakerProfiles,
  listShowAliases,
  listShowHostProfiles,
  listSpeakerSegments,
  PRIOR_EPISODES,
  postponeIdentification,
  queueIdentifications,
  reapStuckIdentifications,
  retryIdentification,
  updateIdentifiedRow,
  writeEpisodeSpeakers,
  type IdentifyItem,
  type SpeakerRowWrite,
} from "@/services/podcastIndex";

let seq = 0;
const tag = () => `pi-sp-${process.pid}-${++seq}`;

async function newShow(nEpisodes = 1, publishedDaysAgo: (i: number) => number = (i) => i) {
  const db = await getDemoDb();
  const slug = tag();
  const [show] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug, categories: ["comedy"] }).returning({ id: podcasts.id });
  if (nEpisodes === 0) return { podcastId: show.id, episodeIds: [] as string[] };
  const eps = await db
    .insert(episodes)
    .values(
      Array.from({ length: nEpisodes }, (_, i) => ({
        podcastId: show.id,
        guid: `g-${slug}-${i}`,
        slug: `${slug}-${i}`,
        title: `E${i}`,
        datePublished: new Date(Date.UTC(2031, 0, 31) - publishedDaysAgo(i) * 86_400_000).toISOString(),
      })),
    )
    .returning({ id: episodes.id });
  return { podcastId: show.id, episodeIds: eps.map((e) => e.id) };
}

async function person(first: string, last: string, over: Partial<typeof profiles.$inferInsert> = {}) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(profiles)
    .values({ firstName: first, lastName: last, slug: `${first}-${last}-${tag()}`.toLowerCase(), profileType: "reserved", nodeType: "kol", ...over } as typeof profiles.$inferInsert)
    .returning({ id: profiles.id, slug: profiles.slug });
  return row;
}

async function segments(episodeId: string, rows: Array<[string | null, string | null, string]>) {
  const db = await getDemoDb();
  await db.insert(episodeTranscriptSegments).values(
    rows.map(([label, speaker, text], idx) => ({ episodeId, idx, startMs: idx * 1000, endMs: idx * 1000 + 1000, speakerLabel: label, speaker, text })),
  );
}

const row = (over: Partial<SpeakerRowWrite> & Pick<SpeakerRowWrite, "label" | "name">): SpeakerRowWrite => ({
  name_norm: over.name.toLowerCase(),
  role: "guest",
  speaking_ms: 100_000,
  turns: 1,
  first_spoken_ms: 0,
  name_source: "transcript",
  profile_id: null,
  resolution: "unmatched",
  resolution_method: null,
  confidence: null,
  candidates: null,
  evidence: null,
  descriptor: null,
  identity: null,
  ...over,
});

async function speakerRows(episodeId: string) {
  const db = await getDemoDb();
  return db
    .select({ label: episodeSpeakers.label, name: episodeSpeakers.name, resolution: episodeSpeakers.resolution, profileId: episodeSpeakers.profileId, locked: episodeSpeakers.locked })
    .from(episodeSpeakers)
    .where(eq(episodeSpeakers.episodeId, episodeId))
    .orderBy(episodeSpeakers.label);
}

async function speakerOf(episodeId: string) {
  const db = await getDemoDb();
  const rows = await db
    .select({ idx: episodeTranscriptSegments.idx, speaker: episodeTranscriptSegments.speaker })
    .from(episodeTranscriptSegments)
    .where(eq(episodeTranscriptSegments.episodeId, episodeId))
    .orderBy(episodeTranscriptSegments.idx);
  return rows.map((r) => r.speaker);
}

test("writeEpisodeSpeakers writes the rows, renames the segments, and stamps the episode", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const joe = await person("Joe", "Rogan");
  await segments(ep, [["S0", "Speaker 0", "hello"], ["S1", "Speaker 1", "hi"], ["S2", "Speaker 2", "hey"], ["S1", "Speaker 1", "again"]]);
  const n = await writeEpisodeSpeakers(db, {
    episodeId: ep,
    rows: [
      row({ label: "S0", name: "Joe Rogan", role: "host", profile_id: joe.id, resolution: "resolved", resolution_method: "exact_name", confidence: 0.9, candidates: [{ profile_id: joe.id, score: 0.9, features: ["exactName"] }] }),
      row({ label: "S1", name: "Jane Doe", name_source: "title" }),
      row({ label: "S2", name: "Speaker 2", resolution: "unnamed", role: "unknown" }),
    ],
    map: { S0: "Joe Rogan", S1: "Jane Doe", S2: "Speaker 2" },
  });
  assert.equal(n, 3, "three rows are written");
  assert.deepEqual(await speakerOf(ep), ["Joe Rogan", "Jane Doe", "Speaker 2", "Jane Doe"], "segments take the display name");
  const [episode] = await db.select({ map: episodes.speakerMap, at: episodes.speakersIdentifiedAt }).from(episodes).where(eq(episodes.id, ep));
  assert.deepEqual(episode.map, { S0: "Joe Rogan", S1: "Jane Doe", S2: "Speaker 2" });
  assert.ok(episode.at, "the stage timestamp is set");
  const [s0] = await db.select({ podcastId: episodeSpeakers.podcastId, candidates: episodeSpeakers.candidates, publishedAt: episodeSpeakers.publishedAt }).from(episodeSpeakers).where(and(eq(episodeSpeakers.episodeId, ep), eq(episodeSpeakers.label, "S0")));
  assert.equal(s0.podcastId, podcastId);
  assert.ok(s0.publishedAt, "the row carries the episode's date");
  assert.deepEqual(s0.candidates, [{ profile_id: joe.id, score: 0.9, features: ["exactName"] }]);
});

test("a re-run drops a vanished unlocked label, updates the rest, and never overwrites a locked row", async () => {
  const db = await getDemoDb();
  const { episodeIds: [ep] } = await newShow();
  await segments(ep, [["S0", "Speaker 0", "a"], ["S1", "Speaker 1", "b"], ["S2", "Speaker 2", "c"]]);
  await writeEpisodeSpeakers(db, {
    episodeId: ep,
    rows: [row({ label: "S0", name: "Joe Rogan" }), row({ label: "S1", name: "Jane Doe" }), row({ label: "S2", name: "Speaker 2", resolution: "unnamed" })],
    map: { S0: "Joe Rogan", S1: "Jane Doe", S2: "Speaker 2" },
  });
  await db.update(episodeSpeakers).set({ locked: true, name: "Jane Q. Doe" }).where(and(eq(episodeSpeakers.episodeId, ep), eq(episodeSpeakers.label, "S1")));

  const n = await writeEpisodeSpeakers(db, {
    episodeId: ep,
    rows: [row({ label: "S0", name: "Joe Rogan", resolution: "ambiguous" }), row({ label: "S1", name: "Wrong" })],
    map: { S0: "Joe Rogan", S1: "Jane Q. Doe" },
  });
  assert.equal(n, 2, "a vanished unlocked label loses its row");
  const rows = await speakerRows(ep);
  assert.deepEqual(rows.map((r) => [r.label, r.name, r.resolution, r.locked]), [["S0", "Joe Rogan", "ambiguous", false], ["S1", "Jane Q. Doe", "unmatched", true]]);
  assert.deepEqual(await speakerOf(ep), ["Joe Rogan", "Jane Q. Doe", "Speaker 2"], "only mapped labels are renamed");
});

test("a run that swaps two people between labels does not collide on one profile per episode", async () => {
  const db = await getDemoDb();
  const { episodeIds: [ep] } = await newShow();
  const a = await person("Ann", "Alpha");
  const b = await person("Bob", "Beta");
  const resolved = { resolution: "resolved" as const, resolution_method: "exact_name" as const, confidence: 0.9 };
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [row({ label: "S0", name: "Ann Alpha", profile_id: a.id, ...resolved }), row({ label: "S1", name: "Bob Beta", profile_id: b.id, ...resolved })], map: {} });
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [row({ label: "S0", name: "Bob Beta", profile_id: b.id, ...resolved }), row({ label: "S1", name: "Ann Alpha", profile_id: a.id, ...resolved })], map: {} });
  assert.deepEqual((await speakerRows(ep)).map((r) => [r.label, r.profileId]), [["S0", b.id], ["S1", a.id]]);
});

test("one profile per episode is enforced by the database", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const p = await person("Dup", "Licate");
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [row({ label: "S0", name: "Dup Licate", profile_id: p.id, resolution: "resolved" })], map: {} });
  await assert.rejects(
    db.insert(episodeSpeakers).values({ episodeId: ep, podcastId, label: "S9", name: "Dup", nameNorm: "dup", nameSource: "transcript", resolution: "resolved", profileId: p.id }),
    (e: { code?: string; cause?: { code?: string } }) => (e.code ?? e.cause?.code) === "23505",
  );
});

test("segments without a diarization label are matched by their current speaker; unchanged ones are left alone", async () => {
  const db = await getDemoDb();
  const { episodeIds: [ep] } = await newShow();
  await segments(ep, [[null, "Joe", "a"], [null, "Guest", "b"], ["S5", "Joe", "c"]]);
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [], map: { Joe: "Joe Rogan", Guest: "Guest" } });
  assert.deepEqual(await speakerOf(ep), ["Joe Rogan", "Guest", "Joe"], "a labelled segment matches by its label, never its speaker");
});

test("an unknown episode is episode_not_found and writes nothing", async () => {
  const db = await getDemoDb();
  await assert.rejects(
    writeEpisodeSpeakers(db, { episodeId: "00000000-0000-4000-8000-00000000dead", rows: [], map: {} }),
    (e) => isAppError(e) && e.code === "episode_not_found",
  );
});

test("linkSpeakerGroup links the longest unlocked row per episode, renames, locks, and never twice", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [e1, e2, e3] } = await newShow(3);
  const jane = await person("Jane", "Linked");
  await segments(e1, [["S1", "Speaker 1", "hi"], ["S2", "Speaker 2", "hello"]]);
  await writeEpisodeSpeakers(db, { episodeId: e1, rows: [row({ label: "S1", name: "Jane Doe", speaking_ms: 50_000 }), row({ label: "S2", name: "Jane Doe", speaking_ms: 900_000 })], map: { S0: "Host", S1: "Jane Doe", S2: "Jane Doe" } });
  // e2 already links Jane to another voice; e3 has a credited (unlabelled) row.
  await writeEpisodeSpeakers(db, { episodeId: e2, rows: [row({ label: "S0", name: "Jane Doe" }), row({ label: "S1", name: "Jane L", profile_id: jane.id, resolution: "resolved" })], map: {} });
  await db.insert(episodeSpeakers).values({ episodeId: e3, podcastId, label: null, name: "Jane Doe", nameNorm: "jane doe", nameSource: "title", resolution: "unmatched" });

  assert.equal(await linkSpeakerGroup(db, { podcastId, nameNorm: "jane doe", profileId: jane.id, display: "Jane Linked" }), 2);
  const e1Rows = await speakerRows(e1);
  assert.deepEqual(e1Rows.map((r) => [r.label, r.profileId, r.locked]), [["S1", null, false], ["S2", jane.id, true]], "only the longest voice of the episode");
  assert.deepEqual(await speakerOf(e1), ["Jane Doe", "Jane Linked"], "linking renames that voice's segments");
  const [ep1] = await db.select({ map: episodes.speakerMap }).from(episodes).where(eq(episodes.id, e1));
  assert.deepEqual(ep1.map, { S0: "Host", S1: "Jane Doe", S2: "Jane Linked" }, "the map is patched, not replaced");
  assert.deepEqual((await speakerRows(e2)).map((r) => [r.label, r.profileId]), [["S0", null], ["S1", jane.id]], "never an episode where the person already speaks");
  const [credited] = await db.select({ profileId: episodeSpeakers.profileId, method: episodeSpeakers.resolutionMethod, confidence: episodeSpeakers.confidence }).from(episodeSpeakers).where(eq(episodeSpeakers.episodeId, e3));
  assert.deepEqual(credited, { profileId: jane.id, method: "manual", confidence: 1 });
  assert.equal(await linkSpeakerGroup(db, { podcastId, nameNorm: "jane doe", profileId: jane.id, display: "Again" }), 0, "a locked group is not linked twice");
});

test("the planner's reads: episode, segments in order, hosts, existing rows, tracking", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  await db.update(episodes).set({ description: "notes" }).where(eq(episodes.id, ep));
  await segments(ep, [["S0", "Speaker 0", "first"], ["S1", "Speaker 1", "second"]]);
  const host2 = await person("Second", "Host");
  const host1 = await person("First", "Host", { categories: ["comedy"] });
  await db.insert(podcastHosts).values([{ podcastId, profileId: host2.id, position: 1 }, { podcastId, profileId: host1.id, position: 0 }]);

  const episode = await getSpeakerEpisode(db, { episodeId: ep });
  assert.equal(episode?.podcast_id, podcastId);
  assert.equal(episode?.description, "notes");
  assert.deepEqual(episode?.podcast_categories, ["comedy"]);
  assert.match(episode?.date_published ?? "", /^\d{4}-\d{2}-\d{2}T/, "an ISO date");
  assert.equal(await getSpeakerEpisode(db, { episodeId: "00000000-0000-4000-8000-00000000dead" }), null);
  assert.deepEqual((await listSpeakerSegments(db, { episodeId: ep })).map((s) => [s.idx, s.speaker_label, s.text]), [[0, "S0", "first"], [1, "S1", "second"]]);
  const hosts = await listShowHostProfiles(db, { podcastId });
  assert.deepEqual(hosts.map((h) => h.id), [host1.id, host2.id], "primary first");
  assert.deepEqual(hosts[0].categories, ["comedy"]);
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [row({ label: "S0", name: "First Host" })], map: {} });
  assert.deepEqual((await listEpisodeSpeakerRows(db, { episodeId: ep })).map((r) => [r.label, r.locked]), [["S0", false]]);

});

test("names match exact folded full names only, and a single word never queries", async () => {
  const db = await getDemoDb();
  const t = tag().replace(/[^a-z0-9]/g, "");
  const exact = await person("Dan", `Mcclellan${t}`);
  await person("Dan", `Mcclellan${t}-Smith`);
  const found = await findSpeakerProfilesByName(db, { names: [`Dr. Dan McClellan${t}`, "Dan", `DAN MCCLELLAN${t}`] });
  assert.deepEqual(found.map((p) => p.id), [exact.id]);
});

test("show notes: handles find the X account's profile, slugs find theirs", async () => {
  const db = await getDemoDb();
  const t = tag().replace(/[^a-z0-9]/g, "").slice(-12);
  const withHandle = await person("Hand", "Le", { xHandle: `@h${t}`, categories: ["science"] });
  const bySlug = await person("Slug", "Ger");
  const found = await findSpeakerProfilesByHandles(db, { handles: [`H${t.toUpperCase()}`, `@h${t}`, "nobody_here_x"] });
  assert.deepEqual(found.map((p) => [p.id, p.categories]), [[withHandle.id, ["science"]]], "canonical form, read with categories");
  assert.deepEqual((await findSpeakerProfilesBySlugs(db, { slugs: [bySlug.slug, "no-such-slug-x"] })).map((p) => p.id), [bySlug.id]);
  assert.deepEqual(await findSpeakerProfilesByHandles(db, { handles: [] }), []);
});

test("prior speakers come from the show's most recent episodes only, this episode excluded", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds } = await newShow(PRIOR_EPISODES + 3);
  const [current] = episodeIds;
  const people = await Promise.all(episodeIds.map((_, i) => person("Prior", `P${i}`)));
  await db.insert(episodeSpeakers).values(
    episodeIds.map((episodeId, i) => ({
      episodeId,
      podcastId,
      publishedAt: new Date(Date.UTC(2031, 0, 31) - i * 86_400_000).toISOString(),
      label: "S0",
      name: `Prior P${i}`,
      nameNorm: `prior p${i}`,
      nameSource: "transcript",
      resolution: "resolved",
      profileId: people[i].id,
    })),
  );
  const prior = await listPriorSpeakerProfiles(db, { podcastId, excludeEpisodeId: current });
  assert.equal(prior.length, PRIOR_EPISODES);
  assert.ok(!prior.some((p) => p.id === people[0].id), "this episode is excluded");
  assert.deepEqual(prior.map((p) => p.id), people.slice(1, PRIOR_EPISODES + 1).map((p) => p.id), "most recent first");
});

test("aliases: a show's names and the global ones among a list", async () => {
  const db = await getDemoDb();
  const { podcastId } = await newShow(0);
  const jamie = await person("Jamie", "Vernon");
  const t = tag();
  await db.insert(profileAliases).values([
    { profileId: jamie.id, podcastId, alias: "Jamie", aliasNorm: "jamie", kind: "first_name_on_show", source: "review" },
    { profileId: jamie.id, podcastId: null, alias: `Jim ${t}`, aliasNorm: `jim ${t}`, kind: "nickname", source: "admin" },
  ]);
  const show = await listShowAliases(db, { podcastId });
  assert.deepEqual(show.map((a) => [a.alias, a.profile.id]), [["Jamie", jamie.id]]);
  assert.deepEqual((await listGlobalAliases(db, { aliasNorms: [`jim ${t}`, "jamie"] })).map((a) => a.alias), [`Jim ${t}`], "a show alias is not global");
  assert.deepEqual(await listGlobalAliases(db, { aliasNorms: [] }), []);
});

// The identification queue.

async function onlyQueued(podcastId: string) {
  const db = await getDemoDb();
  await db
    .update(speakerIdentifyQueue)
    .set({ availableAt: sql`now() + interval '1 hour'` })
    .where(and(eq(speakerIdentifyQueue.status, "queued"), sql`${speakerIdentifyQueue.podcastId} <> ${podcastId}`));
}

const request = (podcastId: string, episodeId: string, name: string) => ({ podcast_id: podcastId, name_norm: name.toLowerCase(), name, descriptor: null, episode_id: episodeId });

test("the claim takes an available row only, realtime then on-demand then backfill, and spends an attempt", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  await queueIdentifications(db, { requests: [request(podcastId, ep, "Later Guy")], lane: "realtime" });
  await db.update(speakerIdentifyQueue).set({ availableAt: sql`now() + interval '1 hour'` }).where(eq(speakerIdentifyQueue.nameNorm, "later guy"));
  await queueIdentifications(db, { requests: [request(podcastId, ep, "Back Fill")], lane: "backfill" });
  await queueIdentifications(db, { requests: [request(podcastId, ep, "On Demand")], lane: "on_demand" });
  await queueIdentifications(db, { requests: [request(podcastId, ep, "Real Time")], lane: "realtime" });
  await onlyQueued(podcastId);

  const order: string[] = [];
  for (let i = 0; i < 3; i++) order.push((await claimSpeakerIdentification(db))!.name_norm);
  assert.deepEqual(order, ["real time", "on demand", "back fill"]);
  assert.equal(await claimSpeakerIdentification(db), null, "a running row is not claimed again; the later one is not due");
  const states = await listIdentifyStates(db, { podcastId });
  assert.deepEqual(
    states.filter((s) => s.status === "running").map((s) => s.name_norm).sort(),
    ["back fill", "on demand", "real time"],
  );
  const [attempts] = await db.select({ n: speakerIdentifyQueue.attempts, startedAt: speakerIdentifyQueue.startedAt }).from(speakerIdentifyQueue).where(eq(speakerIdentifyQueue.nameNorm, "real time"));
  assert.equal(attempts.n, 1);
  assert.ok(attempts.startedAt);
});

test("queueing keeps an existing row and revives a failed one", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  await queueIdentifications(db, { requests: [request(podcastId, ep, "Kept Done"), request(podcastId, ep, "Was Failed")], lane: "backfill" });
  await db.update(speakerIdentifyQueue).set({ status: "done", outcome: "not_found", attempts: 1 }).where(eq(speakerIdentifyQueue.nameNorm, "kept done"));
  await db.update(speakerIdentifyQueue).set({ status: "failed", attempts: 3, error: "boom" }).where(eq(speakerIdentifyQueue.nameNorm, "was failed"));
  await queueIdentifications(db, { requests: [request(podcastId, ep, "Kept Done"), request(podcastId, ep, "Was Failed")], lane: "realtime" });
  const rows = await db.select({ name: speakerIdentifyQueue.nameNorm, status: speakerIdentifyQueue.status, attempts: speakerIdentifyQueue.attempts, lane: speakerIdentifyQueue.lane, error: speakerIdentifyQueue.error }).from(speakerIdentifyQueue).where(eq(speakerIdentifyQueue.podcastId, podcastId)).orderBy(speakerIdentifyQueue.nameNorm);
  assert.deepEqual(rows, [
    { name: "kept done", status: "done", attempts: 1, lane: "backfill", error: null },
    { name: "was failed", status: "queued", attempts: 0, lane: "realtime", error: null },
  ]);
  await queueIdentifications(db, { requests: [], lane: "realtime" });
});

test("settling an identification: finish, retry, postpone refunds the attempt, fail releases its rows, reap", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const p = await person("Found", "Person");
  await queueIdentifications(db, { requests: ["Fin Ish", "Re Try", "Post Pone", "Fa Il"].map((n) => request(podcastId, ep, n)), lane: "realtime" });
  await onlyQueued(podcastId);
  const items: IdentifyItem[] = [];
  for (let i = 0; i < 4; i++) items.push((await claimSpeakerIdentification(db))!);
  const by = (n: string) => items.find((it) => it.name_norm === n)!;
  await db.insert(episodeSpeakers).values([
    { episodeId: ep, podcastId, label: "S0", name: "Fa Il", nameNorm: "fa il", nameSource: "transcript", resolution: "identifying" },
    { episodeId: ep, podcastId, label: null, name: "Fa Il", nameNorm: "fa il", nameSource: "title", resolution: "identifying", locked: true },
  ]);

  await finishIdentification(db, { item: by("fin ish"), outcome: "linked", profileId: p.id, identity: { person: { name: "Fin Ish" } } });
  const at = new Date(Date.now() + 120_000);
  await retryIdentification(db, { item: by("re try"), error: "web search cap", at });
  await postponeIdentification(db, { item: by("post pone"), at, reason: "cap_reached" });
  await failIdentification(db, { item: by("fa il"), error: "gave up" });

  const q = await db.select({ name: speakerIdentifyQueue.nameNorm, status: speakerIdentifyQueue.status, attempts: speakerIdentifyQueue.attempts, outcome: speakerIdentifyQueue.outcome, profileId: speakerIdentifyQueue.profileId, error: speakerIdentifyQueue.error, startedAt: speakerIdentifyQueue.startedAt, availableAt: speakerIdentifyQueue.availableAt }).from(speakerIdentifyQueue).where(eq(speakerIdentifyQueue.podcastId, podcastId));
  const get = (n: string) => q.find((r) => r.name === n)!;
  assert.deepEqual([get("fin ish").status, get("fin ish").outcome, get("fin ish").profileId, get("fin ish").error], ["done", "linked", p.id, null]);
  assert.deepEqual([get("re try").status, get("re try").attempts, get("re try").error, get("re try").startedAt], ["queued", 1, "web search cap", null]);
  assert.equal(new Date(get("re try").availableAt).getTime(), at.getTime());
  assert.deepEqual([get("post pone").status, get("post pone").attempts, get("post pone").error], ["queued", 0, "cap_reached"]);
  assert.deepEqual([get("fa il").status, get("fa il").error], ["failed", "gave up"]);
  const released = await db.select({ resolution: episodeSpeakers.resolution, locked: episodeSpeakers.locked }).from(episodeSpeakers).where(and(eq(episodeSpeakers.episodeId, ep), eq(episodeSpeakers.nameNorm, "fa il"))).orderBy(episodeSpeakers.locked);
  assert.deepEqual(released, [{ resolution: "unmatched", locked: false }, { resolution: "identifying", locked: true }], "a locked row is never touched");

  await queueIdentifications(db, { requests: [request(podcastId, ep, "Stuck One")], lane: "realtime" });
  await db.update(speakerIdentifyQueue).set({ status: "running", startedAt: sql`now() - interval '2 hours'` }).where(eq(speakerIdentifyQueue.nameNorm, "stuck one"));
  assert.ok((await reapStuckIdentifications(db, { olderThanMinutes: 30 })) >= 1);
  const [stuck] = await db.select({ status: speakerIdentifyQueue.status }).from(speakerIdentifyQueue).where(and(eq(speakerIdentifyQueue.podcastId, podcastId), eq(speakerIdentifyQueue.nameNorm, "stuck one")));
  assert.equal(stuck.status, "queued");
});

test("the waiting rows: context, the group, and an update that never touches a locked row or a taken profile", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const taken = await person("Taken", "Already");
  await db.insert(episodeSpeakers).values([
    { episodeId: ep, podcastId, label: "S0", name: "John Smith", nameNorm: "john smith", nameSource: "title", resolution: "identifying", descriptor: "former CIA officer" },
    { episodeId: ep, podcastId, label: "S1", name: "John Smith", nameNorm: "john smith", nameSource: "transcript", resolution: "identifying", locked: true },
    { episodeId: ep, podcastId, label: "S2", name: "Taken Already", nameNorm: "taken already", nameSource: "transcript", resolution: "resolved", profileId: taken.id },
  ]);
  const item: IdentifyItem = { podcast_id: podcastId, name_norm: "john smith", name: "John Smith", descriptor: null, episode_id: ep, lane: "realtime", attempts: 1 };
  const ctx = await getIdentifyContext(db, { item });
  assert.match(ctx.showName, /^Show pi-sp-/);
  assert.equal(ctx.episodeTitle, "E0");
  assert.equal((await getIdentifyContext(db, { item: { ...item, episode_id: null } })).episodeTitle, "");

  const group = await listIdentifyGroupRows(db, { podcastId, nameNorm: "john smith" });
  assert.deepEqual(group.map((g) => [g.name_source, g.descriptor]), [["title", "former CIA officer"]], "only unlocked waiting rows");
  const rowId = group[0].id;
  const [locked] = await db.select({ id: episodeSpeakers.id }).from(episodeSpeakers).where(and(eq(episodeSpeakers.episodeId, ep), eq(episodeSpeakers.label, "S1")));

  const conflict = await updateIdentifiedRow(db, { update: { id: rowId, profile_id: taken.id, resolution: "resolved", resolution_method: "web_search", confidence: 0.9, identity: null } });
  assert.equal(conflict, "conflict", "the episode already links that profile to another voice");
  const ok = await updateIdentifiedRow(db, { update: { id: rowId, profile_id: null, resolution: "needs_review", resolution_method: null, confidence: null, identity: { existing_profile_ids: [taken.id] } } });
  assert.equal(ok, "ok");
  assert.equal(await updateIdentifiedRow(db, { update: { id: locked.id, profile_id: null, resolution: "not_found", resolution_method: null, confidence: null, identity: null } }), "ok");
  const rows = await db.select({ label: episodeSpeakers.label, resolution: episodeSpeakers.resolution, identity: episodeSpeakers.identity }).from(episodeSpeakers).where(and(eq(episodeSpeakers.episodeId, ep), inArray(episodeSpeakers.label, ["S0", "S1"]))).orderBy(episodeSpeakers.label);
  assert.deepEqual(rows, [
    { label: "S0", resolution: "needs_review", identity: { existing_profile_ids: [taken.id] } },
    { label: "S1", resolution: "identifying", identity: null },
  ]);
});

test("the gold set's episode lookup: by show slug and normalized guid", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  const [episode] = await db.select({ guid: episodes.guid }).from(episodes).where(eq(episodes.id, ep));
  assert.deepEqual(await findEpisodeByShowGuid(db, { podcastSlug: show.slug, guid: `<![CDATA[${episode.guid}]]>` }), { podcastId, episodeId: ep });
  assert.deepEqual(await findEpisodeByShowGuid(db, { podcastSlug: show.slug, guid: "missing-guid" }), { podcastId, episodeId: null });
  assert.deepEqual(await findEpisodeByShowGuid(db, { podcastSlug: "no-such-show-x", guid: episode.guid }), { podcastId: null, episodeId: null });
});


test("a plan computed before an admin link cannot overwrite its locked names or reuse its profile", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const correct = await person("Correct", "Person");
  await segments(ep, [["S0", "Wrong Person", "hello"], ["S1", "Speaker 1", "hi"]]);
  const stale = row({ label: "S0", name: "Wrong Person" });
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [stale], map: { S0: "Wrong Person" } });
  await linkSpeakerGroup(db, { podcastId, nameNorm: "wrong person", profileId: correct.id, display: "Correct Person" });
  await writeEpisodeSpeakers(db, {
    episodeId: ep,
    rows: [stale, row({ label: "S1", name: "Correct Person", profile_id: correct.id, resolution: "resolved", confidence: 1 })],
    map: { S0: "Wrong Person", S1: "Correct Person" },
  });
  const locked = (await speakerRows(ep)).find((r) => r.label === "S0")!;
  assert.equal(locked.locked, true);
  assert.equal(locked.profileId, correct.id);
  assert.equal((await speakerOf(ep))[0], "Correct Person");
  const [stored] = await db.select({ map: episodes.speakerMap }).from(episodes).where(eq(episodes.id, ep));
  assert.equal((stored.map as Record<string, string>).S0, "Correct Person");
  const duplicate = (await speakerRows(ep)).find((r) => r.label === "S1")!;
  assert.equal(duplicate.profileId, null);
  assert.equal(duplicate.resolution, "needs_review");
});


test("a locked speaker keeps the display name saved by the admin's group link", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeIds: [ep] } = await newShow();
  const correct = await person("Canonical", "Name");
  const stale = row({ label: "S0", name: "Episode Name" });
  await segments(ep, [["S0", "Episode Name", "hello"]]);
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [stale], map: { S0: "Episode Name" } });
  await linkSpeakerGroup(db, { podcastId, nameNorm: "episode name", profileId: correct.id, display: "Admin Display" });
  await writeEpisodeSpeakers(db, { episodeId: ep, rows: [stale], map: { S0: "Episode Name" } });
  assert.deepEqual(await speakerOf(ep), ["Admin Display"]);
});
