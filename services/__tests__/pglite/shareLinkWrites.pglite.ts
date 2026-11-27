// services/shareLinks against real SQL (PGlite, demo fixtures): the hub's link editing (the UNIQUE
// index settles a collision, toggle and remove scoped to the page), the batched share-link read
// (by id or slug, never an X handle) and the durable guest share. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationShares, podcasts, profiles, urlAliases } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { checkHubAlias, createHubAlias, getShareLinks, listHubLinks, recordShare, removeHubAlias, setHubAliasDisabled } from "@/services/shareLinks";
import { IDS } from "@/mocks/demo/fixtures/ids";

const NOM = { kind: "nomination" as const, podcastId: IDS.podcastJre, profileId: IDS.profCarmack };
const code = (e: unknown) => (isAppError(e) ? e.code : String(e));

test("the hub lists a page's links, marks the shared one, and makes, toggles and removes its own", async () => {
  const db = await getDemoDb();
  const before = await listHubLinks(db, { ref: NOM });
  assert.deepEqual(before.map((l) => [l.alias, l.source, l.shared]), [["john-on-joe-rogan-experience", "auto", true]]);

  assert.deepEqual(await checkHubAlias(db, { alias: "Carmack-JRE" }), { alias: "carmack-jre", available: true, reason: null });
  assert.deepEqual(await checkHubAlias(db, { alias: "x" }), { alias: "x", available: false, reason: "format" });
  const made = await createHubAlias(db, { ref: NOM, alias: "carmack-jre", createdBy: null });
  // An admin link wins over the auto one.
  assert.deepEqual([made.alias, made.source, made.shared], ["carmack-jre", "admin", true]);
  assert.equal((await checkHubAlias(db, { alias: "carmack-jre" })).reason, "taken");
  await assert.rejects(createHubAlias(db, { ref: NOM, alias: "carmack-jre", createdBy: null }), (e) => code(e) === "alias_taken");

  const off = await setHubAliasDisabled(db, { ref: NOM, alias: "carmack-jre", disabled: true });
  assert.deepEqual([off.disabled, off.shared], [true, false]);
  const other = { kind: "podcast" as const, podcastId: IDS.podcastJre };
  await assert.rejects(setHubAliasDisabled(db, { ref: other, alias: "carmack-jre", disabled: false }), (e) => code(e) === "not_found");
  await assert.rejects(removeHubAlias(db, { ref: other, alias: "carmack-jre" }), (e) => code(e) === "not_found");
  assert.deepEqual(await removeHubAlias(db, { ref: NOM, alias: "carmack-jre" }), { alias: "carmack-jre" });
  assert.equal((await listHubLinks(db, { ref: NOM })).length, 1);
});

test("share links: one batch keyed by the caller's keys, by id or slug; a handle is not an identity", async () => {
  const db = await getDemoDb();
  const [show] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, IDS.podcastJre));
  const [person] = await db.select({ slug: profiles.slug, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, IDS.profCarmack));
  const byId = { kind: "nomination" as const, podcast: IDS.podcastJre, profile: IDS.profCarmack };
  const bySlug = { kind: "nomination" as const, podcast: show.slug!, profile: person.slug };
  const byHandle = { kind: "nomination" as const, podcast: show.slug!, profile: person.xHandle! };
  const none = { kind: "nomination" as const, podcast: IDS.podcastJre, profile: IDS.profAltman };
  const links = await getShareLinks(db, { refs: [byId, bySlug, byHandle, none], origin: "https://dlogos.xyz" });
  const link = { alias: "john-on-joe-rogan-experience", url: "https://dlogos.xyz/d/john-on-joe-rogan-experience", label: "dlogos.xyz/d/john-on-joe-rogan-experience" };
  assert.deepEqual(links[`nomination~${IDS.podcastJre}~${IDS.profCarmack}`], link);
  assert.deepEqual(links[`nomination~${show.slug}~${person.slug}`], link);
  assert.equal(links[`nomination~${show.slug}~${person.xHandle}`], null);
  assert.equal(links[`nomination~${IDS.podcastJre}~${IDS.profAltman}`], null);
});

test("a guest share: keyed by the nominee's profile, one row per sharer, nomination and platform", async () => {
  const db = await getDemoDb();
  const sharer = { profileId: null, email: "fan@example.com", anonId: null };
  const pair = and(eq(nominationShares.podcastId, IDS.podcastJre), eq(nominationShares.nomineeProfileId, IDS.profCarmack), eq(nominationShares.sharerEmail, "fan@example.com"));
  const first = await recordShare(db, { podcastId: IDS.podcastJre, nominee: IDS.profCarmack, platform: "whatsapp", sharer });
  assert.equal(first.isNew, true);
  const [row] = await db.select({ xHandle: nominationShares.xHandle, platform: nominationShares.platform }).from(nominationShares).where(pair);
  assert.deepEqual(row, { xHandle: "@id_aa_carmack", platform: "whatsapp" });
  const [person] = await db.select({ slug: profiles.slug }).from(profiles).where(eq(profiles.id, IDS.profCarmack));
  const again = await recordShare(db, { podcastId: IDS.podcastJre, nominee: person.slug, platform: "whatsapp", sharer });
  assert.equal(again.isNew, false);
  assert.equal((await db.select({ id: nominationShares.id }).from(nominationShares).where(pair)).length, 1);
  await assert.rejects(recordShare(db, { podcastId: IDS.podcastJre, nominee: "@id_aa_carmack", platform: "x", sharer }), (e) => code(e) === "not_found");
  await assert.rejects(recordShare(db, { podcastId: IDS.podcastJre, nominee: IDS.profCarmack, platform: "x", sharer: { profileId: null, email: null, anonId: null } }), (e) => code(e) === "invalid_input");
});

test("a signed-in sharer is the profile alone", async () => {
  const db = await getDemoDb();
  const share = await recordShare(db, { podcastId: IDS.podcastJre, nominee: IDS.profCarmack, platform: "telegram", sharer: { profileId: IDS.fanDaniel, email: "ignored@example.com", anonId: "ph-1" } });
  assert.equal(share.isNew, true);
  const [row] = await db.select({ sharerEmail: nominationShares.sharerEmail, anonId: nominationShares.anonId }).from(nominationShares).where(eq(nominationShares.id, share.shareId!));
  assert.deepEqual(row, { sharerEmail: null, anonId: null });
});

test("an alias row of a removed page cannot be made (the page's FK)", async () => {
  const db = await getDemoDb();
  await assert.rejects(
    createHubAlias(db, { ref: { kind: "podcast", podcastId: "00000000-0000-4000-8000-00000000dead" }, alias: "nowhere-link", createdBy: null }),
    (e) => code(e) === "not_found",
  );
  assert.equal((await db.select({ id: urlAliases.id }).from(urlAliases).where(eq(urlAliases.alias, "nowhere-link"))).length, 0);
});
