// The /d/<alias> short link's read against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { podcasts, profiles, urlAliases } from "@/db/schema";
import { findNominationShareAlias, findAlias } from "@/services/shareLinks";
import { destinationFor } from "@/lib/urlAliases/destination";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const alias = (FIXTURES.url_aliases as Row[])[0];

test("an alias row comes back with the slugs its destination is derived from", async () => {
  const db = await getDemoDb();
  const row = await findAlias(db, String(alias.alias));
  assert.ok(row);
  assert.equal(row.entity_type, alias.entity_type);
  assert.equal(row.disabled, false);
  const [podcast] = await db.select({ slug: podcasts.slug }).from(podcasts).where(eq(podcasts.id, String(alias.podcast_id)));
  const [profile] = await db.select({ slug: profiles.slug, xHandle: profiles.xHandle }).from(profiles).where(eq(profiles.id, String(alias.profile_id)));
  assert.deepEqual(row.podcast, { slug: podcast.slug });
  assert.deepEqual(row.profile, { slug: profile.slug });
  assert.ok(destinationFor(row)?.startsWith(`/podcasts/${encodeURIComponent(String(podcast.slug))}/guests/`));
});

test("an unknown alias is none; a disabled one says so", async () => {
  const db = await getDemoDb();
  assert.equal(await findAlias(db, "no-such-alias"), null);
  await db.update(urlAliases).set({ disabled: true }).where(eq(urlAliases.alias, String(alias.alias)));
  assert.equal((await findAlias(db, String(alias.alias)))?.disabled, true);
  await db.update(urlAliases).set({ disabled: false }).where(eq(urlAliases.alias, String(alias.alias)));
});

test("a nomination's share alias: the newest enabled admin alias, else the auto one the first vote minted", async () => {
  const db = await getDemoDb();
  const [person] = await db.select({ id: profiles.id }).from(profiles).limit(1);
  const [show] = await db.select({ id: podcasts.id }).from(podcasts).limit(1);
  const pair = { podcastId: show.id, nomineeProfileId: person.id };
  await db.delete(urlAliases).where(and(eq(urlAliases.entityType, "nomination"), eq(urlAliases.podcastId, pair.podcastId), eq(urlAliases.profileId, pair.nomineeProfileId)));
  assert.equal(await findNominationShareAlias(db, pair), null);
  const nomination = { entityType: "nomination", podcastId: pair.podcastId, profileId: pair.nomineeProfileId };
  await db.insert(urlAliases).values({ ...nomination, alias: "auto-share-test", source: "auto", createdAt: "2026-10-01T00:00:00Z" });
  assert.equal(await findNominationShareAlias(db, pair), "auto-share-test");
  await db.insert(urlAliases).values([
    { ...nomination, alias: "old-admin-share-test", source: "admin", createdAt: "2026-10-02T00:00:00Z" },
    { ...nomination, alias: "new-admin-share-test", source: "admin", createdAt: "2026-10-03T00:00:00Z" },
    { ...nomination, alias: "off-admin-share-test", source: "admin", createdAt: "2026-10-04T00:00:00Z", disabled: true },
  ]);
  assert.equal(await findNominationShareAlias(db, pair), "new-admin-share-test");
});
