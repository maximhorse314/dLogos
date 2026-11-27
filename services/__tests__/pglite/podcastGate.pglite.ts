// The podcast gate against real SQL: demo mode's PGlite database, built from the generated schema
// and the demo fixtures. Runs under Node's test runner (`npm run test:pglite`); see
// nominationGate.pglite.ts for why not jest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { getPodcastGate } from "@/services/podcasts";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const hostRows = FIXTURES.podcast_hosts as Row[];

const hosted = podcasts.find((p) => hostRows.some((h) => h.podcast_id === p.id))!;
const unhosted = podcasts.find((p) => !hostRows.some((h) => h.podcast_id === p.id))!;

test("finds a podcast by slug with its rendered columns and hosts", async () => {
  const result = await getPodcastGate(await getDemoDb(), { slug: hosted.slug as string });
  const gate = result!;
  assert.equal(gate.id, hosted.id);
  assert.equal(gate.name, hosted.name);
  assert.equal(gate.slug, hosted.slug);
  assert.equal(gate.host, hosted.host ?? null);
  assert.ok(Array.isArray(gate.categories ?? []));

  const expected = hostRows
    .filter((h) => h.podcast_id === hosted.id)
    .sort((a, b) => (a.position as number) - (b.position as number));
  assert.equal(gate.hosts.length, expected.length);
  const first = expected[0];
  const profile = profiles.find((p) => p.id === first.profile_id)!;
  assert.deepEqual(gate.hosts[0], {
    id: first.id,
    profile_id: first.profile_id,
    position: first.position,
    name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.slug,
    slug: profile.slug,
    x_handle: profile.x_handle ?? null,
    image_url: profile.image_url ?? null,
  });
});

test("returns an empty host list for a show with no linked hosts", async () => {
  const result = await getPodcastGate(await getDemoDb(), { slug: unhosted.slug as string });
  assert.equal(result?.id, unhosted.id);
  assert.deepEqual(result?.hosts, []);
});

test("returns null for an unknown slug", async () => {
  const result = await getPodcastGate(await getDemoDb(), { slug: "nope-000000" });
  assert.equal(result, null);
});
