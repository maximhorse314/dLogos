// The profile gate against real SQL: demo mode's PGlite database, built from the generated schema
// and the demo fixtures. Runs under Node's test runner (`npm run test:pglite`); see
// nominationGate.pglite.ts for why not jest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { getProfileGate } from "@/services/profiles";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const profiles = FIXTURES.profiles as Row[];

const speaker = profiles.find((p) => p.node_type === "kol" && p.x_handle)!;
const untyped = profiles.find((p) => p.node_type == null)!;

// The gate reads one table and joins nothing; what it relies on is that the fixture rows loaded
// (db/demo.ts drops a row its constraints reject), so every fixture profile must resolve.
test("loads every fixture profile", async () => {
  const db = await getDemoDb();
  const missing: unknown[] = [];
  for (const p of profiles) {
    const result = await getProfileGate(db, { slug: p.slug as string });
    if (result?.id !== p.id) missing.push(p.slug);
  }
  assert.deepEqual(missing, []);
});

test("finds a profile by slug with the page's columns", async () => {
  const result = await getProfileGate(await getDemoDb(), { slug: speaker.slug as string });
  const gate = result!;
  assert.deepEqual(Object.keys(gate).sort(), [
    "bio",
    "categories",
    "custom_title",
    "first_name",
    "id",
    "image_url",
    "isRegistered",
    "last_name",
    "node_type",
    "page_config",
    "slug",
    "social_links",
    "tags",
    "username",
    "website",
    "x_handle",
  ]);
  assert.equal(gate.id, speaker.id);
  assert.equal(gate.slug, speaker.slug);
  assert.equal(gate.first_name, speaker.first_name ?? null);
  assert.equal(gate.x_handle, speaker.x_handle);
  assert.equal(gate.node_type, "kol");
  assert.equal(gate.isRegistered, Boolean(speaker.supabase_user_id || speaker.dynamic_user_id));
});

test("resolves a missing node_type from the follower count", async () => {
  const result = await getProfileGate(await getDemoDb(), { slug: untyped.slug as string });
  assert.equal(result?.id, untyped.id);
  assert.equal(result?.node_type, "fan");
});

test("returns null for an unknown slug", async () => {
  const result = await getProfileGate(await getDemoDb(), { slug: "nope-000000" });
  assert.equal(result, null);
});
