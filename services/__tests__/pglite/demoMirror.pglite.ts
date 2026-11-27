// The demo store's write mirror and reset against PGlite (db/demo.ts). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb, mirrorDemoWrite, resetDemoDb } from "@/db/demo";
import { profiles } from "@/db/schema";

const id = "d3000000-9999-4000-8000-000000000001";
const row = { id, email: "mirror@example.com", first_name: "Mirror", username: "mirror", slug: "mirror-d39999", created_at: "2026-10-14T00:00:00Z" };
const read = async () => (await (await getDemoDb()).select({ id: profiles.id, firstName: profiles.firstName }).from(profiles).where(eq(profiles.id, id)))[0];

test("a row written through the Supabase fake reaches the Drizzle side, updated and deleted", async () => {
  await mirrorDemoWrite("profiles", [row], false);
  assert.equal((await read())?.firstName, "Mirror");
  await mirrorDemoWrite("profiles", [{ ...row, first_name: "Renamed" }], false);
  assert.equal((await read())?.firstName, "Renamed");
  await mirrorDemoWrite("profiles", [row], true);
  assert.equal(await read(), undefined);
});

test("a table PGlite does not have is skipped", async () => {
  await mirrorDemoWrite("no_such_table", [{ id }], false);
});

test("reset rebuilds from the fixtures: a mirrored row is gone", async () => {
  await mirrorDemoWrite("profiles", [row], false);
  assert.ok(await read());
  await resetDemoDb();
  assert.equal(await read(), undefined);
});
