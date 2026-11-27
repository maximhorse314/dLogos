// The nomination's live counts against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures } from "@/db/schema";
import { getNominationCounts } from "@/services/nominations";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, string | boolean>;
const signatures = FIXTURES.nomination_signatures as Row[];

// The pair with the most signatures, so the count is not trivially 1.
const byPair = new Map<string, Row[]>();
for (const s of signatures) {
  const key = `${s.podcast_id}:${s.nominee_profile_id}`;
  byPair.set(key, [...(byPair.get(key) ?? []), s]);
}
const [pairRows] = Array.from(byPair.values()).sort((a, b) => b.length - a.length);
const subject = { podcastId: String(pairRows[0].podcast_id), nomineeProfileId: String(pairRows[0].nominee_profile_id) };

test("every signature of the pair is loaded", async () => {
  const db = await getDemoDb();
  const loaded = await db
    .select({ id: nominationSignatures.id })
    .from(nominationSignatures)
    .where(and(eq(nominationSignatures.podcastId, subject.podcastId), eq(nominationSignatures.nomineeProfileId, subject.nomineeProfileId)));
  assert.equal(loaded.length, pairRows.length);
});

test("counts every signature of the pair, public or not", async () => {
  const result = await getNominationCounts(await getDemoDb(), subject);
  assert.ok(pairRows.length > 1);
  assert.equal(result?.signatureCount, pairRows.length);
});

test("an unknown pair counts zero", async () => {
  const result = await getNominationCounts(await getDemoDb(), {
    podcastId: subject.podcastId,
    nomineeProfileId: "00000000-0000-0000-0000-000000000000",
  });
  assert.equal(result?.signatureCount, 0);
});
