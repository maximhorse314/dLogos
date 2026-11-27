// A show's live counts against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, topics } from "@/db/schema";
import { getPodcastCounts } from "@/services/podcasts";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const topicRows = FIXTURES.topics as Row[];

// The show with the most signatures, so no count is trivially 0 or 1.
const byShow = new Map<string, Row[]>();
for (const s of signatures) byShow.set(String(s.podcast_id), [...(byShow.get(String(s.podcast_id)) ?? []), s]);
const [podcastId, showSignatures] = Array.from(byShow.entries()).sort((a, b) => b[1].length - a[1].length)[0];
const showTopics = topicRows.filter((t) => t.podcast_id === podcastId);

test("every signature and topic of the show is loaded", async () => {
  const db = await getDemoDb();
  const loaded = await db.select({ id: nominationSignatures.id }).from(nominationSignatures).where(eq(nominationSignatures.podcastId, podcastId));
  assert.equal(loaded.length, showSignatures.length);
  const loadedTopics = await db.select({ id: topics.id }).from(topics).where(eq(topics.podcastId, podcastId));
  assert.equal(loadedTopics.length, showTopics.length);
});

test("counts distinct nominees, every signature (private ones included) and the topics", async () => {
  const result = await getPodcastCounts(await getDemoDb(), { podcastId });
  assert.ok(showSignatures.length > 1);
  assert.ok(showSignatures.some((s) => s.is_public === false), "the show has a private signature to count");
  assert.deepEqual(result, {
    nominees: new Set(showSignatures.map((s) => s.nominee_profile_id)).size,
    votes: showSignatures.length,
    topics: showTopics.length,
  });
});

test("an unknown show counts zero", async () => {
  const result = await getPodcastCounts(await getDemoDb(), { podcastId: "00000000-0000-0000-0000-000000000000" });
  assert.deepEqual(result, { nominees: 0, votes: 0, topics: 0 });
});
