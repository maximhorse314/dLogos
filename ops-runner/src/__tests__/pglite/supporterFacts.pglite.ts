// Parity: the Resend supporter snapshot on Drizzle (services/resend/supporterFacts.ts) answers what
// the SQL function it replaces answers, on the same rows. The function's latest definition is loaded
// from supabase/migrations into PGlite (the app's demo database, DEMO_MODE) and both run per case.
process.env.DEMO_MODE = "1";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { nominationBoosts, nominationShares, nominationSignatures, podcastPledges, podcasts, profiles, topics } from "@/db/schema";
import { getDb } from "../../db";
import { readSupporterFacts } from "../../services/resend/supporterFacts";

const MIGRATION = join(__dirname, "../../../../supabase/migrations/20260625130000_build_supporter_resend_contact_properties.sql");
const SHOW = "00000000-0000-4000-9800-000000000001";
const GUEST = "00000000-0000-4000-9800-000000000002";
const FAN = "00000000-0000-4000-9800-000000000003";

before(async () => {
  const db = await getDb();
  const source = readFileSync(MIGRATION, "utf8");
  await db.execute(sql.raw(source.slice(0, source.indexOf("$$;") + 3)));
  await db.insert(podcasts).values({ id: SHOW, name: "Facts Show", slug: "facts-show-fs0001" });
  await db.insert(profiles).values([
    { id: GUEST, slug: "facts-guest-fs0002", firstName: "Gus", lastName: "Facts", xHandle: "@gusfacts", profileType: "reserved" },
    { id: FAN, slug: "facts-fan-fs0003", firstName: "Fay", lastName: "Fan", email: "Fay@Example.com", profileType: "user" },
  ]);
  await db.insert(nominationSignatures).values([
    { podcastId: SHOW, nomineeProfileId: GUEST, signerId: FAN, email: "fay@example.com", firstName: "Fay", lastName: "Fan", comment: "Yes!", inviteCode: "FS0001", signatureNumber: 1, createdAt: "2026-05-01T10:00:00.000Z" },
    { podcastId: SHOW, nomineeProfileId: GUEST, email: "other@example.com", firstName: "O", lastName: "T", comment: "  ", inviteCode: "FS0002", signatureNumber: 2 },
  ]);
  await db.insert(nominationShares).values({ podcastId: SHOW, nomineeProfileId: GUEST, sharerId: FAN, platform: "x", createdAt: "2026-06-01T10:00:00.000Z" } as never);
  await db.insert(nominationBoosts).values({ podcastId: SHOW, nomineeProfileId: GUEST, email: "FAY@example.com", status: "paid", paidAt: "2026-05-15T10:00:00.000Z", amountCents: 500 } as never);
  await db.insert(topics).values([
    { podcastId: SHOW, creatorId: FAN, content: "Why?", type: "question" },
    { podcastId: SHOW, creatorId: FAN, content: "Because.", type: "statement" },
  ] as never);
});

async function viaFunction(email: string | null, profileId: string | null) {
  const db = await getDb();
  const result = (await db.execute(sql`select * from build_supporter_resend_contact_properties(${email}, ${profileId}::uuid)`)) as unknown as { rows?: Record<string, unknown>[] } | Record<string, unknown>[];
  const rows = Array.isArray(result) ? result : (result.rows ?? []);
  return rows[0];
}

for (const [label, email, profileId] of [
  ["by profile and address", "fay@example.com", FAN],
  ["by address only (any case)", "FAY@EXAMPLE.COM", null],
  ["by profile only", null, FAN],
  ["an address dLogos never saw", "nobody@example.com", null],
] as const) {
  test(`the Drizzle snapshot equals the SQL function: ${label}`, async () => {
    const db = await getDb();
    const expected = await viaFunction(email, profileId);
    const { total_pledges: _pledges, ...actual } = await readSupporterFacts(db, { email, profileId });
    assert.deepEqual(actual, { ...expected, user_id: expected?.user_id ?? null });
    if (label !== "an address dLogos never saw") assert.ok(actual.total_votes > 0 && actual.total_boosts + actual.total_shares > 0, "the case exercises the rows");
  });
}

test("affirmed pledges are counted for the backer's profile, drafts are not", async () => {
  const db = await getDb();
  const pledge = { podcastId: SHOW, backerId: FAN, totalAmountCents: 1000, sendNowAmountCents: 0, splitNowPercent: 0, splitLaterPercent: 100 };
  await db.insert(podcastPledges).values([
    { ...pledge, consentConfirmedAt: "2026-06-02T00:00:00.000Z" },
    { ...pledge, nomineeProfileId: GUEST }, // a draft: never affirmed
  ]);
  assert.equal((await readSupporterFacts(db, { email: null, profileId: FAN })).total_pledges, 1);
  // Pledges are keyed by profile: an address-only contact has none.
  assert.equal((await readSupporterFacts(db, { email: "fay@example.com", profileId: null })).total_pledges, 0);
});
