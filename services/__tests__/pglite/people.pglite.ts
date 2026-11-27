// Making people and hosting shows against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcastHosts, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { createHostProfile, findOrCreatePerson, createPersonFromWeb } from "@/services/profiles/people";
import { listHostedPodcasts, setHostedPodcasts } from "@/services/podcasts";

test("findOrCreatePerson: a known handle is that person; a new one is a reserved kol profile", async () => {
  const db = await getDemoDb();
  const [known] = await db.select({ id: profiles.id, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.profileType, "reserved")).limit(5);
  const withHandle = (await db.select({ id: profiles.id, xHandle: profiles.xHandle }).from(profiles)).find((p) => p.xHandle)!;
  assert.ok(known && withHandle);
  const found = await findOrCreatePerson(db, { name: "Whoever", xHandle: withHandle.xHandle!.toUpperCase() });
  assert.deepEqual([found.created, found.person.id], [false, withHandle.id]);

  const made = await createHostProfile(db, { name: "  Grace   Brewster Hopper ", xHandle: "@GHopper_Test", imageUrl: "https://cdn.test/g.png" });
  assert.equal(made.created, true);
  assert.equal(made.person.first_name, "Grace");
  assert.equal(made.person.last_name, "Brewster Hopper");
  assert.equal(made.person.x_handle, "@ghopper_test");
  assert.equal(made.person.profile_type, "reserved");
  assert.equal(made.person.node_type, "kol");
  const again = await createHostProfile(db, { name: "Grace", xHandle: "ghopper_test" });
  assert.deepEqual([again.created, again.person.id], [false, made.person.id]);

  const xless = await findOrCreatePerson(db, { name: "No Xaccount" });
  assert.equal(xless.created, true);
  assert.equal(xless.person.x_handle, null);
});

test("findOrCreatePerson: a catalyst-style person is a fan with its follower count; kol and no count by default", async () => {
  const db = await getDemoDb();
  const fan = await findOrCreatePerson(db, { name: "Small Account", xHandle: "@small_catalyst_test", nodeType: "fan", xFollowerCount: 812 });
  assert.equal(fan.created, true);
  assert.equal(fan.person.node_type, "fan");
  const [row] = await db.select({ followers: profiles.xFollowerCount, type: profiles.profileType }).from(profiles).where(eq(profiles.id, fan.person.id));
  assert.deepEqual(row, { followers: 812, type: "reserved" });

  const kol = await findOrCreatePerson(db, { name: "Default Person", xHandle: "@default_person_test" });
  assert.equal(kol.person.node_type, "kol");
  const [plain] = await db.select({ followers: profiles.xFollowerCount }).from(profiles).where(eq(profiles.id, kol.person.id));
  assert.equal(plain.followers ?? 0, 0);
});

test("createPersonFromWeb: an X handle or Wikidata id we have is that person; a same-name person comes back as a candidate", async () => {
  const db = await getDemoDb();
  const named = (await db.select({ id: profiles.id, first: profiles.firstName, last: profiles.lastName, xHandle: profiles.xHandle }).from(profiles)).find((p) => p.first && p.last && p.xHandle)!;
  const web = (over: Record<string, unknown> = {}) =>
    ({ name: `${named.first} ${named.last}`, headline: null, image_url: null, person_key: "k1", profiles: [], ...over }) as never;
  const provenance = { query: "q", provider: "anthropic" };

  const byHandle = await createPersonFromWeb(db, { person: web({ profiles: [{ platform: "x", url: `https://x.com/${named.xHandle!.slice(1)}` }] }), provenance });
  assert.deepEqual([byHandle.created, byHandle.profile?.id], [false, named.id]);

  const [wd] = await db.update(profiles).set({ wikidataMetadata: { wikidata_id: "Q424242" } }).where(eq(profiles.id, named.id)).returning({ id: profiles.id });
  const byWikidata = await createPersonFromWeb(db, { person: web({ name: "Other Name", profiles: [{ platform: "wikidata", url: "https://www.wikidata.org/wiki/Q424242" }] }), provenance });
  assert.deepEqual([byWikidata.created, byWikidata.profile?.id], [false, wd.id]);

  const sameName = await createPersonFromWeb(db, { person: web({ name: `${named.first!.toUpperCase()} ${named.last}` }), provenance });
  assert.equal(sameName.created, false);
  assert.equal(sameName.profile, null);
  assert.ok(sameName.existing_candidates?.some((c) => c.id === named.id));
});

test("hosting: list oldest link first; set adds new shows as their last host and removes the rest", async () => {
  const db = await getDemoDb();
  const shows = await db.select({ id: podcasts.id }).from(podcasts).limit(3);
  const { person } = await findOrCreatePerson(db, { name: "Host Person", xHandle: "@host_person_test" });
  assert.deepEqual(await listHostedPodcasts(db, { profileId: person.id }), []);

  const [a, b, c] = shows;
  const before = await db.select({ position: podcastHosts.position }).from(podcastHosts).where(eq(podcastHosts.podcastId, a.id));
  const listed = await setHostedPodcasts(db, { profileId: person.id, podcastIds: [a.id, b.id] });
  assert.deepEqual(new Set(listed.map((p) => p.id)), new Set([a.id, b.id]));
  const [mine] = await db.select({ position: podcastHosts.position }).from(podcastHosts).where(and(eq(podcastHosts.profileId, person.id), eq(podcastHosts.podcastId, a.id)));
  assert.equal(mine.position, before.length ? Math.max(...before.map((r) => r.position)) + 1 : 0, "joins as the last host");

  assert.deepEqual((await setHostedPodcasts(db, { profileId: person.id, podcastIds: [b.id, c.id] })).map((p) => p.id).sort(), [b.id, c.id].sort());
  assert.deepEqual(await setHostedPodcasts(db, { profileId: person.id, podcastIds: [] }), []);
  await assert.rejects(setHostedPodcasts(db, { profileId: person.id, podcastIds: ["00000000-0000-4000-8000-00000000f00d"] }), (e) => isAppError(e) && e.code === "not_found");
});

test("getPerson: by username (registered), else X handle, else slug; with hosted shows and a node type", async () => {
  const db = await getDemoDb();
  const { getPerson } = await import("@/services/profiles/person");
  const all = await db.select({ id: profiles.id, username: profiles.username, xHandle: profiles.xHandle, slug: profiles.slug }).from(profiles);
  const withUsername = all.find((p) => p.username)!;
  const byUsername = await getPerson(db, { identifier: withUsername.username! });
  assert.equal(byUsername?.id, withUsername.id);
  assert.equal(byUsername?.is_registered, true);
  const handleOnly = all.find((p) => p.xHandle && !p.username)!;
  if (handleOnly) {
    const byHandle = await getPerson(db, { identifier: handleOnly.xHandle!.slice(1) });
    assert.equal(byHandle?.id, handleOnly.id);
    assert.equal(byHandle?.is_registered, false);
    assert.ok(byHandle?.node_type === "kol" || byHandle?.node_type === "fan" || typeof byHandle?.node_type === "string");
    assert.ok(Array.isArray(byHandle?.hosted_podcasts));
  }
  assert.equal(await getPerson(db, { identifier: "nobody-at-all-000" }), null);
});
