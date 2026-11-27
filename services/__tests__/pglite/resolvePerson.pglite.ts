// The one subject resolver (X9) against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { resolvePerson } from "@/services/profiles";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const people = FIXTURES.profiles as Row[];

test("a person by slug (any case), by handle (bare, @, any case) or by id; nothing for the unknown", async () => {
  const db = await getDemoDb();
  const withHandle = people.find((p) => typeof p.x_handle === "string" && p.slug)!;
  assert.ok(withHandle, "a demo profile with a handle");
  const id = String(withHandle.id);

  assert.equal((await resolvePerson(db, String(withHandle.slug).toUpperCase()))?.id, id);
  const bare = String(withHandle.x_handle).replace(/^@/, "");
  assert.equal((await resolvePerson(db, bare))?.id, id);
  assert.equal((await resolvePerson(db, `@${bare.toUpperCase()}`))?.id, id);
  const byId = await resolvePerson(db, id);
  assert.equal(byId?.id, id);
  assert.equal(byId?.slug, withHandle.slug);
  assert.equal(byId?.x_handle, withHandle.x_handle);

  assert.equal(await resolvePerson(db, "no-such-person-000000"), null);
  assert.equal(await resolvePerson(db, "00000000-0000-4000-8000-00000000abcd"), null);
  assert.equal(await resolvePerson(db, "  "), null);
  assert.equal(await resolvePerson(db, null), null);
});
