// `rankPodcastNominees` (the `get_nomination_counts_v2` port) against real SQL (PGlite, demo fixtures).
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, inArray } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcasts, profiles } from "@/db/schema";
import { rankPodcastNominees } from "@/services/discovery";
import { FIXTURES } from "@/mocks/demo/fixtures";

type Row = Record<string, unknown>;
const signatures = FIXTURES.nomination_signatures as Row[];
const profileRows = FIXTURES.profiles as Row[];

const byShow = new Map<string, Row[]>();
for (const s of signatures) byShow.set(String(s.podcast_id), [...(byShow.get(String(s.podcast_id)) ?? []), s]);
// The busiest show with a clear leader (more than one nominee, the first ahead of the second).
const leaderOf = (rows: Row[]) => {
  const n = new Map<string, number>();
  for (const s of rows) n.set(String(s.nominee_profile_id), (n.get(String(s.nominee_profile_id)) ?? 0) + 1);
  const top = Array.from(n.values()).sort((a, b) => b - a);
  return top.length > 1 && top[0] > top[1];
};
const [podcastId, showSignatures] = Array.from(byShow.entries())
  .filter(([, rows]) => leaderOf(rows))
  .sort((a, b) => b[1].length - a[1].length)[0];
const counts = new Map<string, number>();
for (const s of showSignatures) counts.set(String(s.nominee_profile_id), (counts.get(String(s.nominee_profile_id)) ?? 0) + 1);
const ranked = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);

test("every signature and nominee profile of the show is loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: nominationSignatures.id }).from(nominationSignatures).where(eq(nominationSignatures.podcastId, podcastId))).length, showSignatures.length);
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(inArray(profiles.id, Array.from(counts.keys())))).length, counts.size);
  assert.ok(counts.size > 1 && ranked[0][1] > ranked[1][1]);
});

test("nominees by signature count with slug, handle and the show's nominee total", async () => {
  const result = await rankPodcastNominees(await getDemoDb(), { podcastId, limit: 10 });
  assert.equal(result?.total, counts.size);
  assert.deepEqual(
    result?.rows,
    ranked.map(([id, total]) => {
      const p = profileRows.find((r) => r.id === id)!;
      return { nominee_profile_id: id, slug: p.slug, x_handle: p.x_handle ?? null, total_count: total };
    }),
  );
});

test("the limit slices the rows, never the total", async () => {
  const result = await rankPodcastNominees(await getDemoDb(), { podcastId, limit: 1 });
  assert.deepEqual(result?.rows.map((r) => r.nominee_profile_id), [ranked[0][0]]);
  assert.equal(result?.total, counts.size);
});

test("a show with no signatures is empty", async () => {
  const result = await rankPodcastNominees(await getDemoDb(), { podcastId: "00000000-0000-0000-0000-000000000000", limit: 3 });
  assert.deepEqual(result, { rows: [], total: 0 });
});

const show = (FIXTURES.podcasts as Row[]).find((p) => p.id === podcastId)!;
const [topId, topVotes] = ranked[0];
const top = profileRows.find((p) => p.id === topId)!;

test("the show and its nominees' profiles behind the share card are loaded", async () => {
  const db = await getDemoDb();
  assert.equal((await db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.slug, String(show.slug)))).length, 1);
  assert.ok(top.x_handle, "the top nominee has an X handle");
});

