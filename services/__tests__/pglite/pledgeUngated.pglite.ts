// REVOCATION IS NEVER GATED (D6), on rows. "You can revoke at any time" is the promise the whole
// conditional model rests on: a kill-switch that also switched off revocation would turn a pause
// into a trap, with pledges live and the backer unable to get out. A gate consulted for the RECEIPT
// is fine (the outbox reads `pledge_communications_enabled`); a gate that changes the OUTCOME is
// not. The source-level half (no gate branch in the revocation, the refund, the beneficiary writes
// or the webhook) is `__tests__/app/api/v2/pledges/[id]/ungated-paths.test.ts`. `npm run test:pglite`.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPledgeTestDb, pledgeRow, type PledgeTestDb } from "./_pledgeDb";
import { revokePledge } from "@/services/pledges/revokePledge";

let t: PledgeTestDb;

before(async () => {
  t = await createPledgeTestDb([]);
});

async function setConfig(key: string, value: string) {
  await t.pg.query("delete from app_configs where key = $1", [key]);
  await t.pg.query("insert into app_configs (key, value) values ($1, $2)", [key, value]);
}

test("a backer revokes with EVERY switch off, and the pledge is revoked", async () => {
  for (const key of ["pledge_saving_enabled", "pledge_charging_enabled", "pledge_communications_enabled"]) await setConfig(key, "false");
  const tag = randomUUID().slice(0, 8);
  const podcastId = await t.insert("podcasts", { name: `Show ${tag}`, slug: `show-${tag}` });
  const nomineeId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `guest-${tag}`, first_name: "Guest", profile_type: "reserved" });
  const backerId = await t.insert("profiles", { email: `${randomUUID()}@x.test`, slug: `fan-${tag}`, first_name: "Fan", profile_type: "user" });
  const pledgeId = await t.insert("podcast_pledges", pledgeRow(podcastId, { nominee_profile_id: nomineeId, backer_id: backerId }));

  const result = await revokePledge(t.db, { profileId: backerId, pledgeId });

  assert.equal(result.outcome, "revoked");
  const [row] = await t.rows<{ status: string; conditional_status: string }>("select status, conditional_status from podcast_pledges where id = $1", [pledgeId]);
  assert.equal(row.conditional_status, "canceled");
  assert.notEqual(result.receipt.status, "recorded", "the receipt switch is off, so no receipt is recorded");
});
