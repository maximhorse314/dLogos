// The partner API's token auth, request ledger and feed lookup against real SQL (PGlite). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodes, partnerApiRequests, partnerApiTokens, podcasts } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { authenticatePartnerToken, countRecentPartnerRequests, hashPartnerToken, recordPartnerRequest } from "@/services/partnerTokens";
import { findPodcastByFeedUrl } from "@/services/podcastCatalog/feedUrl";

/**
 * drizzle-kit 0.31 mangles `partner_api_tokens.scopes`' array default (`'{"RAY['episodes:process'::tex"}'`),
 * so the demo schema's CREATE fails and PGlite skips both partner tables (docs/tech-debt.md). Create
 * them here as the migration does, until `scripts/db-schema-fix.mjs` patches the default.
 */
async function partnerTables() {
  const db = await getDemoDb();
  await db.execute(sql`create table if not exists partner_api_tokens (
    id uuid primary key default gen_random_uuid(), name text not null, token_prefix text not null, token_hash text not null unique,
    scopes text[] not null default array['episodes:process'], daily_request_cap integer not null default 25 check (daily_request_cap > 0),
    created_by text not null, created_at timestamptz not null default now(), revoked_at timestamptz, last_used_at timestamptz)`);
  await db.execute(sql`create table if not exists partner_api_requests (
    id uuid primary key default gen_random_uuid(), token_id uuid not null references partner_api_tokens(id) on delete cascade,
    episode_id uuid references episodes(id) on delete set null, created_at timestamptz not null default now())`);
  return db;
}

const unauthorized = (reason: string) => (e: unknown) => isAppError(e) && e.code === "unauthorized" && e.details?.reason === reason;

test("a live token authenticates and is touched; a missing, unknown or revoked one is unauthorized", async () => {
  const db = await partnerTables();
  const [live] = await db
    .insert(partnerApiTokens)
    .values({ name: "Live", tokenPrefix: "dlg_pt_live", tokenHash: hashPartnerToken("dlg_pt_live_secret"), createdBy: "test", dailyRequestCap: 3 })
    .returning({ id: partnerApiTokens.id });
  await db.insert(partnerApiTokens).values({ name: "Old", tokenPrefix: "dlg_pt_old", tokenHash: hashPartnerToken("dlg_pt_old_secret"), createdBy: "test", revokedAt: new Date().toISOString() });

  const token = await authenticatePartnerToken(db, { authorization: "Bearer dlg_pt_live_secret" });
  assert.equal(token.id, live.id);
  assert.equal(token.daily_request_cap, 3);
  assert.equal(token.name, "Live");
  const [touched] = await db.select({ at: partnerApiTokens.lastUsedAt }).from(partnerApiTokens).where(eq(partnerApiTokens.id, live.id));
  assert.ok(touched.at, "last_used_at set");

  await assert.rejects(authenticatePartnerToken(db, { authorization: null }), unauthorized("missing"));
  await assert.rejects(authenticatePartnerToken(db, { authorization: "Basic abc" }), unauthorized("missing"));
  await assert.rejects(authenticatePartnerToken(db, { authorization: "Bearer nope" }), unauthorized("invalid"));
  await assert.rejects(authenticatePartnerToken(db, { authorization: "Bearer dlg_pt_old_secret" }), unauthorized("invalid"));
});

test("the ledger counts this token's requests of the last 24 hours only", async () => {
  const db = await partnerTables();
  const [a] = await db.insert(partnerApiTokens).values({ name: "A", tokenPrefix: "a", tokenHash: hashPartnerToken("a"), createdBy: "t" }).returning({ id: partnerApiTokens.id });
  const [b] = await db.insert(partnerApiTokens).values({ name: "B", tokenPrefix: "b", tokenHash: hashPartnerToken("b"), createdBy: "t" }).returning({ id: partnerApiTokens.id });
  assert.equal(await countRecentPartnerRequests(db, a.id), 0);
  await db.insert(partnerApiRequests).values({ tokenId: a.id, createdAt: new Date(Date.now() - 25 * 3600_000).toISOString() });
  await db.insert(partnerApiRequests).values({ tokenId: b.id });
  const [episode] = await db.select({ id: episodes.id }).from(episodes).limit(1);
  assert.ok(episode, "a demo episode is loaded");
  await recordPartnerRequest(db, { tokenId: a.id, episodeId: episode.id });
  assert.equal(await countRecentPartnerRequests(db, a.id), 1);
  assert.equal(await countRecentPartnerRequests(db, b.id), 1);
});

test("the feed lookup: invalid, none, the caller's exact spelling first, then the oldest", async () => {
  const db = await getDemoDb();
  assert.deepEqual(await findPodcastByFeedUrl(db, "nope"), { kind: "invalid" });
  assert.deepEqual(await findPodcastByFeedUrl(db, "https://feeds.example.test/missing"), { kind: "none" });

  const add = (slug: string, feedUrl: string, createdAt: string) =>
    db.insert(podcasts).values({ name: slug, slug, feedUrl, createdAt }).returning({ id: podcasts.id }).then((r) => r[0].id);
  const older = await add("feed-older", "http://feeds.example.test/show", "2020-01-01T00:00:00Z");
  const exact = await add("feed-exact", "https://feeds.example.test/show", "2021-01-01T00:00:00Z");
  const found = await findPodcastByFeedUrl(db, "https://feeds.example.test/show");
  assert.equal(found.kind === "found" && found.podcast.id, exact);
  const slashed = await findPodcastByFeedUrl(db, "https://feeds.example.test/show/");
  assert.equal(slashed.kind === "found" && slashed.podcast.id, exact, "the same scheme ranks before the other scheme");
  const http = await findPodcastByFeedUrl(db, "http://feeds.example.test/show");
  assert.equal(http.kind === "found" && http.podcast.id, older);
  const twin = await add("feed-twin", "https://feeds.example.test/show", "2022-01-01T00:00:00Z");
  const tie = await findPodcastByFeedUrl(db, "https://feeds.example.test/show");
  assert.equal(tie.kind === "found" && tie.podcast.id, exact, "same spelling: the older row");
  assert.notEqual(twin, exact);
});
