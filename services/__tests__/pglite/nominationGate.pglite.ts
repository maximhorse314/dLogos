// The nomination gate against real SQL: demo mode's PGlite database, built from the generated
// schema and the demo fixtures. Runs under Node's test runner (`npm run test:pglite`), because
// PGlite's WebAssembly loader needs native ESM, which jest's CJS environment does not provide.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcastNominationMetadata, podcasts as podcastsTable, profiles as profilesTable } from "@/db/schema";
import { getNominationGate } from "@/services/nominations";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, string>;
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const signatures = FIXTURES.nomination_signatures as Row[];
const metadata = ((FIXTURES as Record<string, unknown>).podcast_nomination_metadata ?? []) as Row[];

// A pair that also has a metadata row, so the hidden-flag subquery joins a real row.
const signature = signatures.find((s) => metadata.some((m) => m.podcast_id === s.podcast_id && m.nominee_profile_id === s.nominee_profile_id)) ?? signatures[0];
const podcast = podcasts.find((p) => p.id === signature.podcast_id)!;
const nominee = profiles.find((p) => p.id === signature.nominee_profile_id)!;
const pairSignatures = signatures.filter((s) => s.podcast_id === podcast.id && s.nominee_profile_id === nominee.id);
const pairMetadata = metadata.filter((m) => m.podcast_id === podcast.id && m.nominee_profile_id === nominee.id);

// Every row the gate joins must actually be in PGlite: a fixture dropped on load (foreign-key
// order, a rejected column) would otherwise pass as an empty join.
test("the fixture rows the gate joins are loaded", async () => {
  const db = await getDemoDb();
  const [p] = await db.select({ id: podcastsTable.id }).from(podcastsTable).where(eq(podcastsTable.slug, podcast.slug));
  assert.equal(p?.id, podcast.id, "podcast row");
  const [n] = await db.select({ id: profilesTable.id }).from(profilesTable).where(eq(profilesTable.slug, nominee.slug));
  assert.equal(n?.id, nominee.id, "nominee profile row");
  const loaded = await db
    .select({ id: nominationSignatures.id })
    .from(nominationSignatures)
    .where(and(eq(nominationSignatures.podcastId, podcast.id), eq(nominationSignatures.nomineeProfileId, nominee.id)));
  assert.ok(pairSignatures.length > 0);
  assert.equal(loaded.length, pairSignatures.length, "every signature of the pair");
  const loadedMeta = await db
    .select({ podcastId: podcastNominationMetadata.podcastId })
    .from(podcastNominationMetadata)
    .where(and(eq(podcastNominationMetadata.podcastId, podcast.id), eq(podcastNominationMetadata.nomineeProfileId, nominee.id)));
  assert.equal(loadedMeta.length, pairMetadata.length, "the pair's metadata row");
});

test("finds a nominated pair with its signature count", async () => {
  const result = await getNominationGate(await getDemoDb(), { podcastSlug: podcast.slug, nomineeSlug: nominee.slug });
  assert.equal(result?.podcastId, podcast.id);
  assert.equal(result?.nomineeProfileId, nominee.id);
  const hidden = pairMetadata.some((m) => (m.page_config as unknown as { hidden?: boolean } | null)?.hidden === true);
  assert.equal(result?.hidden, hidden);
  assert.equal(result?.signatureCount, pairSignatures.length);
});

test("returns null for an unknown slug", async () => {
  const result = await getNominationGate(await getDemoDb(), { podcastSlug: podcast.slug, nomineeSlug: "nobody-000000" });
  assert.deepEqual(result, null);
});

test("returns null for a profile with no signature on the show", async () => {
  const unnominated = profiles.find((p) => !signatures.some((s) => s.podcast_id === podcast.id && s.nominee_profile_id === p.id))!;
  const result = await getNominationGate(await getDemoDb(), { podcastSlug: podcast.slug, nomineeSlug: unnominated.slug });
  assert.deepEqual(result, null);
});
