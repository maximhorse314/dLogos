// The web-people search's cache and call ledger, and a pick's refusals, against real SQL (PGlite).
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { webPeopleSearches } from "@/db/schema";
import { readCache, readSearch, writeCache } from "@/services/webPeopleSearch/cache";
import { countCallerCallsToday, countSearchCallsToday, logSearchCall } from "@/services/webPeopleSearch/log";
import { mintPersonFromPick } from "@/services/webPeopleSearch";
import type { CachedWebPerson, WebSearchCallLog } from "@/services/webPeopleSearch/types";

process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true";

const PERSON: CachedWebPerson = { name: "Sam Altman", headline: "CEO", profiles: [], person_key: "key-sam-altman" };
const CALL: WebSearchCallLog = {
  query_normalized: "sam altman",
  surface: "nominate",
  provider: "gemini",
  model: "m",
  outcome: "ok",
  result_count: 1,
  search_queries: 1,
  tokens_in: 1,
  tokens_out: 1,
  latency_ms: 10,
  error_code: null,
  caller_hash: "caller-a",
  caller_tier: "app",
};

test("the cache: a write upserts on the query, a read counts its hit, an expired row is a miss", async () => {
  const db = await getDemoDb();
  const first = await writeCache(db, "sam altman", "gemini", [PERSON]);
  const again = await writeCache(db, "sam altman", "anthropic", [PERSON]);
  assert.equal(again.id, first.id, "one row per query");
  assert.equal(again.provider, "anthropic");
  const hit = await readCache(db, "sam altman");
  assert.deepEqual(hit?.results, [PERSON]);
  const [row] = await db.select({ hits: webPeopleSearches.hitCount }).from(webPeopleSearches).where(eq(webPeopleSearches.id, first.id));
  assert.equal(row.hits, 1);
  await db.update(webPeopleSearches).set({ expiresAt: sql`now() - interval '1 minute'` as unknown as string }).where(eq(webPeopleSearches.id, first.id));
  assert.equal(await readCache(db, "sam altman"), null);
  assert.equal((await readSearch(db, first.id))?.id, first.id, "a pick still finds its search by id");
});

test("the ledger: every call counts today, the caller's own calls apart", async () => {
  const db = await getDemoDb();
  const before = await countSearchCallsToday(db);
  await logSearchCall(db, CALL);
  await logSearchCall(db, { ...CALL, outcome: "error", caller_hash: "caller-b" });
  assert.equal(await countSearchCallsToday(db), before + 2);
  assert.equal(await countCallerCallsToday(db, "caller-a"), 1);
  assert.equal(await countCallerCallsToday(db, "nobody"), 0);
});

test("a pick names a search and a person in it; anything else is refused", async () => {
  const db = await getDemoDb();
  await assert.rejects(mintPersonFromPick(db, { searchId: "00000000-0000-4000-8000-00000000f00d", personKey: PERSON.person_key }), { code: "web_search_not_found" });
  const fresh = await writeCache(db, "ada lovelace", "gemini", [{ ...PERSON, name: "Ada Lovelace", person_key: "key-ada" }]);
  await assert.rejects(mintPersonFromPick(db, { searchId: fresh.id, personKey: "key-nobody" }), { code: "web_search_not_found" });
  await db.update(webPeopleSearches).set({ expiresAt: sql`now() - interval '1 minute'` as unknown as string }).where(eq(webPeopleSearches.id, fresh.id));
  await assert.rejects(mintPersonFromPick(db, { searchId: fresh.id, personKey: "key-ada" }), { code: "web_search_expired" });
  process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "false";
  await assert.rejects(mintPersonFromPick(db, { searchId: fresh.id, personKey: "key-ada" }), { code: "web_people_search_disabled" });
  process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true";
});
