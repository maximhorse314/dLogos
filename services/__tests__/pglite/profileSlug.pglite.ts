// Demo mode runs one Postgres trigger, `profiles_auto_slug` (db/demo.ts): a profile a sign-in creates gets its slug, as
// in production, so the viewer has a page (`viewerDisplay().profileHref`) and the phone's Profile tab opens it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { insertProfile } from "@/services/auth/profiles";

test("a profile inserted without a slug gets <kebab-name>-<6 hex>, as profiles_auto_slug does", async () => {
  const db = await getDemoDb();
  const named = await insertProfile(db, { email: "slug-named@example.com", firstName: "Zoë", lastName: "Ávila" });
  assert.match(named.slug, /^zoe-avila-[0-9a-f]{6}$/);

  // An email-only sign-up (the 123456 demo code): no name, no username, no X handle.
  const bare = await insertProfile(db, { email: "slug-bare@example.com" });
  assert.match(bare.slug, /^profile-[0-9a-f]{6}$/);
});

test("a slug the writer gives is kept", async () => {
  const db = await getDemoDb();
  const given = await insertProfile(db, { email: "slug-given@example.com", slug: "given-slug-abc123" });
  assert.equal(given.slug, "given-slug-abc123");
});
