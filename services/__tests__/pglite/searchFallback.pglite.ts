// `services/search`'s Postgres answers (no Elasticsearch client here, so every search falls back)
// against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getDemoDb } from "@/db/demo";
import { searchNominations, searchPodcasts, searchSpeakers } from "@/services/search";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { IDS } from "@/mocks/demo/fixtures/ids";

// A node URL the client refuses at construction: there is no client, and search answers from Postgres.
process.env.ELASTICSEARCH_NODE = "not a url";

type Row = Record<string, unknown>;
const podcasts = FIXTURES.podcasts as Row[];
const profiles = FIXTURES.profiles as Row[];
const jre = podcasts.find((p) => p.id === IDS.podcastJre)!;
const carmack = profiles.find((p) => p.id === IDS.profCarmack)!;

const carmackName = [carmack.first_name, carmack.last_name].filter(Boolean).join(" ");

test("podcasts by their exact name, any case, from the database", async () => {
  const found = await searchPodcasts(await getDemoDb(), { query: String(jre.name).toUpperCase(), limit: 10 });
  assert.equal(found.source, "database");
  assert.ok(found.podcasts.some((p) => p.id === IDS.podcastJre));
  assert.ok(found.podcasts.every((p) => p.relevance_score === 0));
});

test("speakers by exact name or handle, listed people only, biggest audience first", async () => {
  const db = await getDemoDb();
  const byName = await searchSpeakers(db, { name: carmackName.toLowerCase(), limit: 10 });
  assert.equal(byName.source, "database");
  assert.ok(byName.profiles.some((p) => p.id === IDS.profCarmack));
  const byHandle = await searchSpeakers(db, { xHandle: String(carmack.x_handle), limit: 10 });
  assert.ok(byHandle.profiles.some((p) => p.id === IDS.profCarmack));
  const nobody = await searchSpeakers(db, { name: "zzzz-nobody", limit: 10 });
  assert.deepEqual(nobody, { profiles: [], source: null });
});

test("nominations: the best person's and show's nominations, as search results", async () => {
  const db = await getDemoDb();
  const { nominations, total } = await searchNominations(db, { query: carmackName, limit: 6 });
  assert.ok(total >= nominations.length);
  assert.ok(nominations.length > 0);
  assert.ok(nominations.every((n) => n.href.startsWith("/podcasts/") && n.podcast_id && n.speaker_name));
});
