// `getFanVoteCounts` (the profile page's `get_podcast_nomination_votes_count` reads) against real
// SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures } from "@/db/schema";
import { getFanVoteCounts } from "@/services/profiles";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const own = (id: string) => signatures.filter((s) => s.signer_id === id);
const signers = Array.from(new Set(signatures.map((s) => s.signer_id).filter(Boolean).map(String)));
// A fan with public votes on more than one nominee, and one with a private vote.
const busy = signers.find((id) => new Set(own(id).filter((s) => s.is_public !== false).map((s) => s.nominee_profile_id)).size > 1)!;
const privateVoter = signers.find((id) => own(id).some((s) => s.is_public === false))!;

test("every signature of both fans is loaded", async () => {
  const db = await getDemoDb();
  for (const id of [busy, privateVoter]) {
    assert.equal((await db.select({ id: nominationSignatures.id }).from(nominationSignatures).where(eq(nominationSignatures.signerId, id))).length, own(id).length);
  }
});

for (const [label, fan] of [["a busy fan", () => busy], ["a fan with a private vote", () => privateVoter]] as const) {
  test(`${label}: public votes and distinct nominees`, async () => {
    const id = fan();
    const shown = own(id).filter((s) => s.is_public !== false);
    const result = await getFanVoteCounts(await getDemoDb(), { profileId: id });
    assert.deepEqual(result, { votes: shown.length, nominees: new Set(shown.map((s) => s.nominee_profile_id)).size });
  });
}

test("the private vote is not counted", async () => {
  const result = await getFanVoteCounts(await getDemoDb(), { profileId: privateVoter });
  assert.ok((result?.votes ?? 0) < own(privateVoter).length);
});

test("a fan with no votes counts zero", async () => {
  const result = await getFanVoteCounts(await getDemoDb(), { profileId: "00000000-0000-0000-0000-000000000000" });
  assert.deepEqual(result, { votes: 0, nominees: 0 });
});
