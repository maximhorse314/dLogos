/** @jest-environment node */
// HTTP-only cases of the partner RSS resolve. The lookup runs on PGlite (services/__tests__/pglite/partnerApi.pglite.ts).
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
const authenticatePartnerToken = jest.fn();
jest.mock("@/services/partnerTokens", () => ({ authenticatePartnerToken: (...a: unknown[]) => authenticatePartnerToken(...a) }));
const findPodcastByFeedUrl = jest.fn();
jest.mock("@/services/podcastCatalog/feedUrl", () => ({
  ...jest.requireActual("@/services/podcastCatalog/feedUrl"),
  findPodcastByFeedUrl: (...a: unknown[]) => findPodcastByFeedUrl(...a),
}));

import { AppError } from "@/lib/errors";
import { GET, OPTIONS, POST } from "@/app/api/v2/partner/podcasts/resolve/route";

const PODCAST = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", slug: "the-show-1234abcd", name: "The Show", feed_url: "https://feeds.example.com/show" };
const call = (query: string, authorization = "Bearer dlg_pt_ok") =>
  GET(new Request(`http://localhost/api/v2/partner/podcasts/resolve${query}`, { headers: { authorization } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  authenticatePartnerToken.mockResolvedValue({ id: "tok", daily_request_cap: 25 });
  findPodcastByFeedUrl.mockResolvedValue({ kind: "found", podcast: PODCAST });
});
afterEach(() => jest.restoreAllMocks());

it("returns the podcast id and slug for a feed", async () => {
  const res = await call(`?rss_url=${encodeURIComponent("https://feeds.example.com/show/")}`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    success: true,
    data: { podcast_id: PODCAST.id, slug: PODCAST.slug, name: PODCAST.name, feed_url: PODCAST.feed_url },
    message: "Use podcast_id or slug as `podcast` in POST /api/v2/partner/episodes/process.",
    error: null,
  });
  expect(findPodcastByFeedUrl).toHaveBeenCalledWith("db", "https://feeds.example.com/show/");
});

it("rejects a bad or missing token before reading anything", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "invalid" } }));
  const res = await call("?rss_url=https://x.test/feed");
  expect(res.status).toBe(401);
  expect(await res.json()).toMatchObject({ error: "unauthorized", message: "Invalid or revoked token." });
  authenticatePartnerToken.mockRejectedValueOnce(new AppError("unauthorized", { details: { reason: "missing" } }));
  expect(await (await call("?rss_url=https://x.test/feed", "")).json()).toMatchObject({ message: "Missing bearer token." });
  expect(findPodcastByFeedUrl).not.toHaveBeenCalled();
});

it("a failed token lookup is token_lookup_failed (500)", async () => {
  authenticatePartnerToken.mockRejectedValueOnce(new Error("db down"));
  const res = await call("?rss_url=https://x.test/feed");
  expect(res.status).toBe(500);
  expect(await res.json()).toMatchObject({ error: "token_lookup_failed" });
});

it("404s a feed we do not carry; 400s a missing rss_url and a non-http one", async () => {
  findPodcastByFeedUrl.mockResolvedValueOnce({ kind: "none" });
  const none = await call("?rss_url=https://feeds.example.com/unknown");
  expect(none.status).toBe(404);
  expect(await none.json()).toMatchObject({ error: "podcast_not_found", message: "No podcast in our catalog uses that RSS feed." });

  const missing = await call("");
  expect(missing.status).toBe(400);
  expect(await missing.json()).toMatchObject({ error: "invalid_query", message: "Send ?rss_url=<the podcast's RSS feed URL>." });

  findPodcastByFeedUrl.mockResolvedValueOnce({ kind: "invalid" });
  const ftp = await call("?rss_url=ftp://feeds.example.com/show");
  expect(ftp.status).toBe(400);
  expect(await ftp.json()).toMatchObject({ error: "invalid_rss_url", message: "rss_url must be an http(s) URL." });
});

it("answers 503 on a statement timeout (Drizzle wraps it as cause), never 404", async () => {
  findPodcastByFeedUrl.mockRejectedValueOnce(Object.assign(new Error("query failed"), { cause: { code: "57014" } }));
  const res = await call("?rss_url=https://feeds.example.com/show");
  expect(res.status).toBe(503);
  expect(await res.json()).toMatchObject({ error: "temporarily_unavailable" });
});

it("another failed read is internal_error (500)", async () => {
  findPodcastByFeedUrl.mockRejectedValueOnce(new Error("boom"));
  const res = await call("?rss_url=https://feeds.example.com/show");
  expect(res.status).toBe(500);
  expect(await res.json()).toMatchObject({ error: "internal_error" });
});

it("refuses POST with a JSON 405 and answers a preflight with 204", async () => {
  const post = POST();
  expect(post.status).toBe(405);
  expect(await post.json()).toMatchObject({ error: "method_not_allowed", message: "Method not allowed." });
  expect(OPTIONS().status).toBe(204);
});
