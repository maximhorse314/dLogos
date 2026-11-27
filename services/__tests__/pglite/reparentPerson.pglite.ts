// `reparentPerson` (services/profiles/merge.ts) against the database function it replaces,
// `reparent_nominee_content` (latest definition, read from supabase/migrations): the same rows go
// into two databases, one runs the SQL, the other the Drizzle port, and the rows they leave behind
// must be equal. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { reparentPerson } from "@/services/profiles/merge";
import { createPledgeTestDb, type PledgeTestDb } from "./_pledgeDb";

const FROM = randomUUID();
const TO = randomUUID();
const CATALYST = randomUUID();
const OTHER = randomUUID();
const SHOW = randomUUID();
const SECOND_SHOW = randomUUID();

/** One person's content, covering each rule of the move: plain moves, and the two dedupes the unique indexes need. */
async function seed(t: PledgeTestDb) {
  for (const [id, slug] of [[FROM, "from-person"], [TO, "to-person"], [CATALYST, "catalyst-person"], [OTHER, "other-person"]]) {
    await t.insert("profiles", { id, slug, profile_type: "reserved" });
  }
  for (const [id, slug] of [[SHOW, "show-one"], [SECOND_SHOW, "show-two"]]) await t.insert("podcasts", { id, slug, name: slug });

  const signature = (nominee: string, n: number) => ({ podcast_id: SHOW, nominee_profile_id: nominee, first_name: "Fan", last_name: String(n), email: `fan${n}@example.com`, invite_code: `code${n}` });
  await t.insert("nomination_signatures", signature(FROM, 1));
  await t.insert("nomination_signatures", signature(FROM, 2));
  await t.insert("nomination_signatures", signature(TO, 3));

  let named = 0;
  const catalyst = (nominee: string, catalystId: string | null, podcastId = SHOW) => ({ podcast_id: podcastId, nominee_profile_id: nominee, catalyst_profile_id: catalystId, name: `Catalyst ${++named}` });
  await t.insert("nomination_catalysts", catalyst(FROM, CATALYST)); // the target has the same catalyst: dropped
  await t.insert("nomination_catalysts", catalyst(TO, CATALYST));
  await t.insert("nomination_catalysts", catalyst(FROM, OTHER)); // moves
  await t.insert("nomination_catalysts", catalyst(FROM, null)); // unlinked: moves
  await t.insert("nomination_catalysts", catalyst(OTHER, FROM)); // the person as a catalyst, the target already one: dropped
  await t.insert("nomination_catalysts", catalyst(OTHER, TO));
  await t.insert("nomination_catalysts", catalyst(OTHER, FROM, SECOND_SHOW)); // the person as a catalyst elsewhere: moves

  await t.insert("nomination_catalyst_research", { podcast_id: SHOW, nominee_profile_id: FROM, status: "done" }); // the target's wins
  await t.insert("nomination_catalyst_research", { podcast_id: SHOW, nominee_profile_id: TO, status: "running" });
  await t.insert("nomination_catalyst_research", { podcast_id: SECOND_SHOW, nominee_profile_id: FROM, status: "done" }); // moves

  await t.insert("nomination_videos", { podcast_id: SHOW, nominee_profile_id: FROM, x_handle: "@from" });
}

/** Every row the move touches, in a stable order, without generated ids. */
async function snapshot(t: PledgeTestDb) {
  return {
    signatures: await t.rows("select nominee_profile_id, email from nomination_signatures order by email"),
    catalysts: await t.rows("select podcast_id, nominee_profile_id, catalyst_profile_id from nomination_catalysts order by podcast_id, nominee_profile_id, catalyst_profile_id nulls first"),
    research: await t.rows("select podcast_id, nominee_profile_id, status from nomination_catalyst_research order by podcast_id, nominee_profile_id"),
    videos: await t.rows("select nominee_profile_id from nomination_videos"),
  };
}

test("reparentPerson leaves the same rows as reparent_nominee_content", async () => {
  const sqlSide = await createPledgeTestDb(["reparent_nominee_content"]);
  const drizzleSide = await createPledgeTestDb([]);
  await seed(sqlSide);
  await seed(drizzleSide);

  await sqlSide.rows("select public.reparent_nominee_content($1, $2)", [FROM, TO]);
  await reparentPerson(drizzleSide.db, { fromId: FROM, toId: TO });

  const expected = await snapshot(sqlSide);
  assert.deepEqual(await snapshot(drizzleSide), expected);
  // The rules held (not just equal): nothing is left on the old person, and each dedupe kept the target's row.
  assert.equal(expected.signatures.filter((r) => r.nominee_profile_id === FROM).length, 0);
  assert.equal(expected.catalysts.length, 5);
  const research = Object.fromEntries(expected.research.map((r) => [String(r.podcast_id), `${r.nominee_profile_id}:${r.status}`]));
  assert.deepEqual(research, { [SHOW]: `${TO}:running`, [SECOND_SHOW]: `${TO}:done` });
  assert.deepEqual(expected.videos, [{ nominee_profile_id: TO }]);
});

test("reparentPerson refuses the same or a missing person, as the function did", async () => {
  const { db } = await createPledgeTestDb([]);
  await assert.rejects(reparentPerson(db, { fromId: FROM, toId: FROM }), /distinct non-null profile ids/);
  await assert.rejects(reparentPerson(db, { fromId: "", toId: TO }), /distinct non-null profile ids/);
});
