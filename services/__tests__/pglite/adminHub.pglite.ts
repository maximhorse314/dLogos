// The Admin Hub's own services against real SQL (PGlite, demo fixtures): the grant (`hubRole`),
// notes, the seeding checklist (the `get_admin_seeding_status` port), the momentum counts (the
// `hub_overview_counts` port), managers, prompts, candidates, attribution, autoseed and the taxonomy
// seed after a vote. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { adminEntityNotes, aiPrompts, nominationSignatures, podcastManagers, podcasts, profiles, topics } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { ANY_PODCAST, addHubManager, createHubHost, hubCards, hubNominationMetadata, hubNominationUpdates, hubCreateAlias, hubLinks, hubPerson, hubPodcast, hubRemoveAlias, saveHubCarousel, saveHubShareOverrides, addHubNote, hubCounts, hubRole, hubSeedingStatus, hubTopics, listHubManagers, listHubNotes, removeHubManager, requireHubRole } from "@/services/admin";
import { authorFor, autoseedMissing, candidatePodcasts, getPrompt, listPrompts, missingTaxonomyAfterVote, savePrompt } from "@/services/seeding";
import { SEEDING_SECTIONS } from "@/lib/admin/seedingTracker/sections";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const shares = FIXTURES.nomination_shares as Row[];
const admin = { email: "ops@dlogos.xyz", userId: null };
const stranger = { email: "fan@example.com", userId: null };
const manager = { email: "host@show.fm", userId: null };

// The busiest pair in the fixtures.
const byPair = new Map<string, number>();
for (const s of signatures) byPair.set(`${s.podcast_id}|${s.nominee_profile_id}`, (byPair.get(`${s.podcast_id}|${s.nominee_profile_id}`) ?? 0) + 1);
const [pairKey] = Array.from(byPair.entries()).sort((a, b) => b[1] - a[1])[0];
const [podcastId, profileId] = pairKey.split("|");
const nomination = { kind: "nomination" as const, podcastId, profileId };
const podcastRef = { kind: "podcast" as const, podcastId };
const speakerRef = { kind: "speaker" as const, profileId };

const rejectsWith = (code: string) => (e: unknown) => isAppError(e) && e.code === code;

test("the fixture pair's signatures and shares are loaded", async () => {
  const db = await getDemoDb();
  const pair = and(eq(nominationSignatures.podcastId, podcastId), eq(nominationSignatures.nomineeProfileId, profileId));
  assert.equal((await db.select({ id: nominationSignatures.id }).from(nominationSignatures).where(pair)).length, byPair.get(pairKey));
  assert.ok((await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.id, podcastId))).length === 1);
  assert.ok((await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, profileId))).length === 1);
});

test("hubRole: a dLogos address is admin, a podcast_managers row makes a manager of that show only", async () => {
  const db = await getDemoDb();
  assert.equal(await hubRole(db, { actor: admin, podcastId }), "admin");
  assert.equal(await hubRole(db, { actor: stranger, podcastId }), null);
  await db.insert(podcastManagers).values({ podcastId, email: manager.email, addedByEmail: admin.email }).onConflictDoNothing();
  assert.equal(await hubRole(db, { actor: manager, podcastId }), "manager");
  assert.equal(await hubRole(db, { actor: manager, podcastId: ANY_PODCAST }), "manager");
  assert.equal(await hubRole(db, { actor: manager, podcastId: null }), null);
  await assert.rejects(requireHubRole(db, { actor: stranger, podcastId }), rejectsWith("forbidden"));
  await db.delete(podcastManagers).where(eq(podcastManagers.email, manager.email));
});

test("notes: added under the verified caller's address, listed newest first, scoped to the page", async () => {
  const db = await getDemoDb();
  const first = await addHubNote(db, { ref: nomination, body: "first", actor: admin });
  const second = await addHubNote(db, { ref: nomination, body: "second", actor: admin });
  await addHubNote(db, { ref: podcastRef, body: "show note", actor: admin });
  assert.equal(first.authorEmail, admin.email);
  const listed = await listHubNotes(db, { ref: nomination, actor: admin });
  assert.deepEqual(listed.slice(0, 2).map((n) => n.id).sort(), [first.id, second.id].sort());
  assert.ok(listed.every((n) => n.body !== "show note"));
  await assert.rejects(listHubNotes(db, { ref: nomination, actor: stranger }), rejectsWith("forbidden"));
  await db.delete(adminEntityNotes).where(eq(adminEntityNotes.authorEmail, admin.email));
});

test("seeding status: every registry section for each kind, flags and lastSeededAt consistent", async () => {
  const db = await getDemoDb();
  for (const ref of [nomination, podcastRef, speakerRef]) {
    const status = await hubSeedingStatus(db, { ref, actor: admin });
    assert.deepEqual(status.sections.map((s) => s.id), SEEDING_SECTIONS[ref.kind].map((s) => s.key));
    if (!status.sections.some((s) => s.seeded)) assert.equal(status.lastSeededAt, null);
  }
  // A podcast with a description in the fixtures reports it seeded.
  const [show] = await db.select({ description: podcasts.description }).from(podcasts).where(eq(podcasts.id, podcastId));
  const podcastStatus = await hubSeedingStatus(db, { ref: podcastRef, actor: admin });
  assert.equal(podcastStatus.sections.find((s) => s.id === "description")?.seeded, !!show?.description?.trim());
});

test("seeding status: AI topics on the pair flip the nomination's topics flag and set lastSeededAt", async () => {
  const db = await getDemoDb();
  const [creator] = await db.select({ id: profiles.id }).from(profiles).limit(1);
  const [row] = await db
    .insert(topics)
    .values({ podcastId, speakerProfileId: profileId, title: "P8 test topic", type: "statement", source: "ai", creatorId: creator.id })
    .returning({ id: topics.id, createdAt: topics.createdAt });
  const status = await hubSeedingStatus(db, { ref: nomination, actor: admin });
  assert.equal(status.sections.find((s) => s.id === "topics")?.seeded, true);
  assert.ok(status.lastSeededAt && Date.parse(status.lastSeededAt) >= Date.parse(row.createdAt!) - 1);
  await db.delete(topics).where(eq(topics.id, row.id));
});

test("hubCounts (the hub_overview_counts port) matches the fixtures for each kind", async () => {
  const db = await getDemoDb();
  const pairSigs = signatures.filter((s) => s.podcast_id === podcastId && s.nominee_profile_id === profileId);
  const c = await hubCounts(db, nomination);
  assert.equal(c.votes, pairSigs.length);
  assert.equal(c.comments, pairSigs.filter((s) => typeof s.comment === "string" && s.comment.trim().length > 0).length);
  assert.equal(c.shares, shares.filter((s) => s.podcast_id === podcastId && s.nominee_profile_id === profileId).length);
  const show = await hubCounts(db, podcastRef);
  assert.equal(show.votes, signatures.filter((s) => s.podcast_id === podcastId).length);
  assert.equal(show.nominations, new Set(signatures.filter((s) => s.podcast_id === podcastId).map((s) => s.nominee_profile_id)).size);
  assert.ok(show.top && show.top.votes >= 1);
  const person = await hubCounts(db, speakerRef);
  assert.equal(person.votes, signatures.filter((s) => s.nominee_profile_id === profileId).length);
  assert.equal(person.shows, new Set(signatures.filter((s) => s.nominee_profile_id === profileId).map((s) => s.podcast_id)).size);
});

test("managers: a podcast page's, added and removed through the grant; the codes for a duplicate and a stranger", async () => {
  const db = await getDemoDb();
  const added = await addHubManager(db, { ref: podcastRef, email: "New@Show.fm ", actor: admin });
  assert.equal(added.email, "new@show.fm");
  await assert.rejects(addHubManager(db, { ref: podcastRef, email: "new@show.fm", actor: admin }), rejectsWith("already_manager"));
  assert.ok((await listHubManagers(db, { ref: podcastRef, actor: admin })).some((m) => m.email === "new@show.fm"));
  await assert.rejects(listHubManagers(db, { ref: nomination, actor: admin }), rejectsWith("invalid_input"));
  await assert.rejects(addHubManager(db, { ref: podcastRef, email: "x@y.z", actor: stranger }), rejectsWith("forbidden"));
  assert.deepEqual(await removeHubManager(db, { ref: podcastRef, email: "new@show.fm", actor: admin }), { email: "new@show.fm" });
  await assert.rejects(removeHubManager(db, { ref: podcastRef, email: "new@show.fm", actor: admin }), rejectsWith("not_a_manager"));
});

test("createHubHost: a new reserved person, the same one for a known handle; a stranger is refused first", async () => {
  const db = await getDemoDb();
  const made = await createHubHost(db, { podcastId, name: "Hub Host", xHandle: "hubhosttest", imageUrl: null, actor: admin });
  assert.equal(made.created, true);
  assert.equal(made.profile.x_handle, "@hubhosttest");
  const again = await createHubHost(db, { podcastId, name: "Someone Else", xHandle: "hubhosttest", imageUrl: null, actor: admin });
  assert.deepEqual(again, { created: false, profile: made.profile });
  await assert.rejects(createHubHost(db, { podcastId, name: "Nope", xHandle: null, imageUrl: null, actor: stranger }), rejectsWith("forbidden"));
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.firstName, "Nope"))).length, 0);
});

test("hubPerson: a speaker's profile for an admin by slug; a manager and a missing person are refused", async () => {
  const db = await getDemoDb();
  const [person] = await db.select({ id: profiles.id, slug: profiles.slug }).from(profiles).where(eq(profiles.id, profileId));
  const found = await hubPerson(db, { identifier: person.slug, actor: admin });
  assert.equal(found.id, person.id);
  assert.ok(Array.isArray(found.hosted_podcasts));
  await assert.rejects(hubPerson(db, { identifier: person.slug, actor: manager }), rejectsWith("forbidden"));
  await assert.rejects(hubPerson(db, { identifier: "no-such-person-anywhere", actor: admin }), rejectsWith("not_found"));
});

test("hubPodcast: a podcast's row with its hosts for an admin or the show's manager; a stranger and a missing show are refused", async () => {
  const db = await getDemoDb();
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  const found = await hubPodcast(db, { slug: show.slug!, actor: admin });
  assert.equal(found.id, podcastId);
  assert.ok(Array.isArray(found.hosts));
  await assert.rejects(hubPodcast(db, { slug: show.slug!, actor: stranger }), rejectsWith("forbidden"));
  await db.insert(podcastManagers).values({ podcastId, email: manager.email, addedByEmail: admin.email }).onConflictDoNothing();
  assert.equal((await hubPodcast(db, { slug: show.slug!, actor: manager })).id, podcastId);
  await db.delete(podcastManagers).where(eq(podcastManagers.email, manager.email));
  await assert.rejects(hubPodcast(db, { slug: "no-such-podcast-anywhere", actor: admin }), rejectsWith("not_found"));
});

test("cards, carousel, overrides and links: through the grant, on the share services' rows", async () => {
  const db = await getDemoDb();
  const cards = await hubCards(db, { ref: podcastRef, actor: admin });
  assert.equal(cards.uploads.length, 9);
  assert.equal(cards.customTitle, null);
  assert.equal(cards.pledge, null);
  await assert.rejects(hubCards(db, { ref: podcastRef, actor: stranger }), rejectsWith("forbidden"));

  await assert.rejects(saveHubCarousel(db, { ref: podcastRef, slots: [1, 1], actor: admin }), (e: unknown) => isAppError(e) && e.code === "invalid_input" && e.details?.reason === "duplicate_slot");
  await assert.rejects(saveHubCarousel(db, { ref: podcastRef, slots: [9], actor: admin }), (e: unknown) => isAppError(e) && e.details?.reason === "carousel_slot_missing");
  assert.deepEqual(await saveHubCarousel(db, { ref: podcastRef, slots: [], actor: admin }), { slots: [] });

  const saved = await saveHubShareOverrides(db, { ref: podcastRef, overrides: {}, actor: admin });
  assert.ok("share_overrides" in saved);
  await assert.rejects(saveHubShareOverrides(db, { ref: podcastRef, overrides: {}, actor: stranger }), rejectsWith("forbidden"));

  const link = await hubCreateAlias(db, { ref: podcastRef, alias: "p8-hub-link", actor: admin });
  assert.equal(link.alias, "p8-hub-link");
  assert.ok((await hubLinks(db, { ref: podcastRef, actor: admin })).some((l) => l.alias === "p8-hub-link"));
  await assert.rejects(hubCreateAlias(db, { ref: podcastRef, alias: "p8-hub-link", actor: admin }), rejectsWith("alias_taken"));
  assert.deepEqual(await hubRemoveAlias(db, { ref: podcastRef, alias: "p8-hub-link", actor: admin }), { alias: "p8-hub-link" });
  await assert.rejects(hubLinks(db, { ref: podcastRef, actor: stranger }), rejectsWith("forbidden"));
});

test("nomination rows: the pair's details and updates by profile id, through the grant", async () => {
  const db = await getDemoDb();
  const meta = await hubNominationMetadata(db, { ref: nomination, actor: admin });
  assert.equal(meta.podcast_id, podcastId);
  assert.equal(meta.nominee_profile_id, profileId);
  const page = await hubNominationUpdates(db, { ref: nomination, actor: admin });
  assert.ok(Array.isArray(page.updates) && page.total >= page.updates.length);
  await assert.rejects(hubNominationMetadata(db, { ref: podcastRef, actor: admin }), rejectsWith("invalid_input"));
  await assert.rejects(hubNominationUpdates(db, { ref: nomination, actor: stranger }), rejectsWith("forbidden"));
});

test("prompts: a save creates the key's active row, a second edits it in place; get and list read it", async () => {
  const db = await getDemoDb();
  const key = "p8.test.prompt";
  await assert.rejects(getPrompt(db, { key }), rejectsWith("not_found"));
  const created = await savePrompt(db, { key, patch: { system_prompt: "sys", provider: "claude" } });
  assert.equal(created.version, 1);
  assert.equal(created.is_active, true);
  assert.equal(created.output_schema, null);
  const edited = await savePrompt(db, { key, patch: { user_prompt: "user" } });
  assert.equal(edited.id, created.id);
  assert.equal(edited.system_prompt, "sys");
  assert.equal((await getPrompt(db, { key })).user_prompt, "user");
  assert.ok((await listPrompts(db, { actor: admin })).some((p) => p.key === key));
  await assert.rejects(listPrompts(db, { actor: stranger }), rejectsWith("forbidden"));
  await db.delete(aiPrompts).where(eq(aiPrompts.key, key));
});

test("candidatePodcasts: real shows, never the podcast itself, de-duped, at most max", async () => {
  const db = await getDemoDb();
  const out = await candidatePodcasts(db, { podcastId, actor: admin, max: 5 });
  assert.ok(out.length <= 5);
  assert.equal(new Set(out.map((c) => c.slug)).size, out.length);
  const [own] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, podcastId));
  assert.ok(out.every((c) => c.slug !== own.slug));
});

test("authorFor: the @dlogosxyz seeder by default, the admin's own profile with the toggle off, loud when missing", async () => {
  const db = await getDemoDb();
  const [seeder] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.xHandle, "@dlogosxyz"));
  assert.equal(await authorFor(db, { postAsDlogos: undefined, userId: "00000000-0000-4000-8000-000000000000" }), seeder.id);
  await assert.rejects(authorFor(db, { postAsDlogos: false, userId: "00000000-0000-4000-8000-000000000000" }));
});

test("autoseedMissing: existing AI topics as suggestions, a seed request only for what is missing", async () => {
  const db = await getDemoDb();
  const out = await autoseedMissing(db, { podcastId });
  const aiTopics = (FIXTURES.topics as Row[]).filter((t) => t.podcast_id === podcastId && t.source === "ai" && !t.speaker_x_handle);
  assert.equal(out.suggestions.length, Math.min(aiTopics.length, 6));
  if (out.seed) assert.deepEqual(out.seed.scopes, ["podcast"]);
  assert.deepEqual(await autoseedMissing(db, { podcastId: "00000000-0000-4000-8000-000000000000" }), { suggestions: [], alreadySeeded: false, seed: null });
});

test("missingTaxonomyAfterVote: asks only for the subjects missing taxonomy", async () => {
  const db = await getDemoDb();
  const requests = await missingTaxonomyAfterVote(db, { podcastId, nomineeProfileId: profileId, xHandle: null });
  for (const r of requests) assert.ok(r.sections && r.sections.length === 1);
  const [show] = await db.select({ categories: podcasts.categories, tags: podcasts.tags }).from(podcasts).where(eq(podcasts.id, podcastId));
  const showMissing = !(show.categories?.length && show.tags?.length);
  assert.equal(requests.some((r) => r.scopes?.[0] === "podcast"), showMissing);
  // Nothing about a pair with no rows decides a podcast or speaker request.
  const none = await missingTaxonomyAfterVote(db, { podcastId: "00000000-0000-4000-8000-000000000000", nomineeProfileId: "00000000-0000-4000-8000-000000000001" });
  assert.deepEqual(none.map((r) => r.scopes?.[0]), ["nomination"]);
});

test("hubTopics: the show's or the pair's topics, every source, through the grant", async () => {
  const db = await getDemoDb();
  const all = (FIXTURES.topics as Row[]).filter((t) => t.podcast_id === podcastId);
  const show = await hubTopics(db, { podcastId, actor: admin });
  assert.equal(show.length, Math.min(all.length, 100));
  const pair = await hubTopics(db, { podcastId, speakerProfileId: profileId, actor: admin });
  assert.equal(pair.length, all.filter((t) => t.speaker_profile_id === profileId).length);
  await assert.rejects(hubTopics(db, { podcastId, actor: stranger }), rejectsWith("forbidden"));
});
