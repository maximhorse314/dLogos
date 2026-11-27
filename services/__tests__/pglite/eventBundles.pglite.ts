// The event responses list returns the bytes the read before it returned (`_oracle/panelResponses.ts`, frozen on
// 2026-10-21: the access check, then the list, by the show's id), now as one statement keyed by the show's id or
// by its slug (the responses page's Server Actions have only the address). Every actor shape (staff, a manager in
// another case, a stranger, no address, a malformed one) × both events and an unknown form; through demo mode's
// PGlite driver and through the live client (node-postgres over the wire, `_wire.ts`). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { connectLive, type Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { isAppError } from "@/lib/errors";
import { listPanelResponses } from "@/services/podcasts";
import { listPanelResponses as oldList } from "./_oracle/panelResponses";
import { serveOverTcp, type ServedPglite } from "./_wire";
import { DEBATE, EVENT_SLUG, MANAGER_EMAIL, PANEL, STAFF_EMAIL, seedEventShow } from "./_eventShow";

let demo: Db;
let live: Db;
let served: ServedPglite;
let podcastId: string;

before(async () => {
  demo = await getDemoDb();
  podcastId = await seedEventShow(demo);
  served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client);
  live = connectLive(served.url);
});

after(async () => {
  await (live as unknown as { $client: Pool }).$client.end();
  await served.close();
});

const drivers = (): Array<[string, Db]> => [
  ["pglite", demo],
  ["wire", live],
];
const EMAILS = [STAFF_EMAIL, MANAGER_EMAIL.toUpperCase(), "stranger@example.com", null, "not an address"];
const FORMS = [PANEL.formKey, DEBATE.formKey, "no-such-form"];

/** The rows, or the refusal's code: what a caller can observe. */
const outcome = (read: Promise<unknown>) =>
  read.then(
    (rows) => ({ rows }),
    (error: unknown) => ({ error: isAppError(error) ? error.code : String(error) }),
  );

test("by the show's id or its slug: the old rows (or the old refusal) for every actor and form", async () => {
  for (const [driver, db] of drivers()) {
    for (const email of EMAILS) {
      for (const formKey of FORMS) {
        const actor = { email };
        const expected = await outcome(oldList(demo, { podcastId, formKey, actor }));
        const name = `${driver}: ${email ?? "no address"}, ${formKey}`;
        assert.deepEqual(await outcome(listPanelResponses(db, { podcastId, formKey, actor })), expected, `${name}, by id`);
        assert.deepEqual(await outcome(listPanelResponses(db, { podcastSlug: EVENT_SLUG, formKey, actor })), expected, `${name}, by slug`);
      }
    }
  }
  const staff = await listPanelResponses(demo, { podcastSlug: EVENT_SLUG, formKey: PANEL.formKey, actor: { email: STAFF_EMAIL } });
  assert.equal(staff.length, 14, "the panel's responses, the other event's left out");
});

test("an unknown show: staff see no rows, anyone else is refused (the page 404s before either)", async () => {
  const read = (email: string) => outcome(listPanelResponses(live, { podcastSlug: "no-such-show", formKey: PANEL.formKey, actor: { email } }));
  assert.deepEqual(await read(STAFF_EMAIL), { rows: [] });
  assert.deepEqual(await read(MANAGER_EMAIL), { error: "forbidden" });
});

test("one statement per read, none for an actor who cannot be a manager", async () => {
  for (const [email, expected] of [[STAFF_EMAIL, 1], [MANAGER_EMAIL, 1], ["stranger@example.com", 1], [null, 0], ["not an address", 0]] as const) {
    const { statements } = await served.record(() => outcome(listPanelResponses(live, { podcastSlug: EVENT_SLUG, formKey: PANEL.formKey, actor: { email } })));
    assert.equal(statements.length, expected, `${email ?? "no address"}: ${statements.length} statements`);
  }
});
