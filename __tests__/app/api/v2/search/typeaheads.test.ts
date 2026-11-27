/** @jest-environment node */
/**
 * The GET typeaheads kept as routes (podcasts, profiles, nominations, web people), through their
 * App Router handlers: the HTTP half (method, query, status, caching, the caller-cap headers). The
 * searches themselves run on PGlite (`services/__tests__/pglite/searchFallback.pglite.ts`,
 * `webPeopleSearch.pglite.ts`).
 */
jest.mock("@/db/client", () => ({ getDb: jest.fn(async () => ({})) }));
jest.mock("@/services/search", () => ({ searchPodcasts: jest.fn(), searchSpeakers: jest.fn(), searchNominations: jest.fn() }));
jest.mock("@/services/webPeopleSearch", () => ({
  ...jest.requireActual("@/services/webPeopleSearch/log"),
  searchWebPeople: jest.fn(),
  callerDailyCap: (tier: string) => (tier === "app" ? 200 : 20),
}));

import { AppError } from "@/lib/errors";
import { searchNominations, searchPodcasts, searchSpeakers } from "@/services/search";
import { searchWebPeople } from "@/services/webPeopleSearch";
import * as podcastsRoute from "@/app/api/v2/podcasts/route";
import * as profilesRoute from "@/app/api/v2/profiles/search/route";
import * as nominationsRoute from "@/app/api/v2/search/nominations/route";
import * as webPeopleRoute from "@/app/api/v2/search/web-people/route";

let ip = 0;
const get = (path: string, init: RequestInit = {}) =>
  new Request(`https://dlogos.xyz${path}`, { ...init, headers: { "x-forwarded-for": `40.0.0.${++ip}`, ...(init.headers as Record<string, string>) } });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe("GET /api/v2/podcasts?search=", () => {
  it("answers the search with its pagination, edge-cached when Elasticsearch answered", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue({ podcasts: [{ id: "p1", name: "Show", slug: "show" }], total: 1, source: "elasticsearch" });
    const res = await podcastsRoute.GET(get("/api/v2/podcasts?search=show&limit=5"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { podcasts: [{ id: "p1", name: "Show", slug: "show" }], pagination: { page: 1, limit: 5, total: 1 } }, error: null });
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    expect(searchPodcasts).toHaveBeenCalledWith({}, { query: "show", category: undefined, page: 1, limit: 5 });
  });

  it("the database fallback is not cached; no search is a 400; the list modes are gone", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue({ podcasts: [], total: 0, source: "database" });
    expect((await podcastsRoute.GET(get("/api/v2/podcasts?search=x"))).headers.get("cache-control")).toBeNull();
    const bad = await podcastsRoute.GET(get("/api/v2/podcasts?sort_by=votes_count"));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ success: false, error: "invalid_input" });
  });

  it("refuses another method", async () => {
    expect((await podcastsRoute.GET(get("/api/v2/podcasts?search=x", { method: "POST" }))).status).toBe(405);
  });
});

describe("GET /api/v2/profiles/search", () => {
  it("is a plain search: what search finds, nothing created", async () => {
    (searchSpeakers as jest.Mock).mockResolvedValue({ profiles: [{ id: "s1", slug: "ada" }], source: "database" });
    const res = await profilesRoute.GET(get("/api/v2/profiles/search?name=ada&is_kol=true"));
    expect(await res.json()).toEqual({ success: true, data: [{ id: "s1", slug: "ada" }], error: null });
    expect(searchSpeakers).toHaveBeenCalledWith({}, { name: "ada", xHandle: undefined, isKol: true, page: 1, limit: 6 });
    (searchSpeakers as jest.Mock).mockResolvedValue({ profiles: [], source: null });
    expect(await (await profilesRoute.GET(get("/api/v2/profiles/search?x_handle=@nobody"))).json()).toEqual({ success: true, data: [], error: null });
  });

  it("needs a name or a handle", async () => {
    expect((await profilesRoute.GET(get("/api/v2/profiles/search"))).status).toBe(400);
  });
});

describe("GET /api/v2/search/nominations", () => {
  it("pages the results and caches them", async () => {
    (searchNominations as jest.Mock).mockResolvedValue({ nominations: [{ id: "n1" }], total: 7 });
    const res = await nominationsRoute.GET(get("/api/v2/search/nominations?q=ada&page=2&limit=3"));
    expect(await res.json()).toEqual({ success: true, data: { nominations: [{ id: "n1" }], pagination: { page: 2, limit: 3, total: 7, totalPages: 3, hasMore: true } }, error: null });
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
  });

  it("a failed search answers a sentence, never internals", async () => {
    (searchNominations as jest.Mock).mockRejectedValue(new Error("es exploded at 10.0.0.3"));
    const res = await nominationsRoute.GET(get("/api/v2/search/nominations?q=ada"));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({ success: false, error: "internal" });
    expect(JSON.stringify(body)).not.toContain("10.0.0.3");
  });

  it("a short query is a 400", async () => {
    expect((await nominationsRoute.GET(get("/api/v2/search/nominations?q=a"))).status).toBe(400);
  });
});

describe("GET /api/v2/search/web-people", () => {
  it("answers the search, the caller bucketed by a hash of their IP", async () => {
    (searchWebPeople as jest.Mock).mockResolvedValue({ search_id: "s", query: "sam", provider: "gemini", people: [], cached: true });
    const res = await webPeopleRoute.GET(get("/api/v2/search/web-people?q=sam&surface=nominate"));
    expect(res.status).toBe(200);
    const [, input] = (searchWebPeople as jest.Mock).mock.calls[0];
    expect(input).toMatchObject({ query: "sam", surface: "nominate", callerTier: "external", callerHash: expect.any(String) });
  });

  it("tells a caller over their allowance the limit and the reset", async () => {
    (searchWebPeople as jest.Mock).mockRejectedValue(new AppError("web_people_search_caller_cap", { details: { limit: 20 } }));
    const res = await webPeopleRoute.GET(get("/api/v2/search/web-people?q=sam"));
    expect(res.status).toBe(429);
    expect(res.headers.get("x-ratelimit-limit")).toBe("20");
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await res.json()).toMatchObject({ success: false, error: "web_people_search_caller_cap", message: expect.stringContaining("20 web searches") });
  });

  it("a switched-off feature is a 503", async () => {
    (searchWebPeople as jest.Mock).mockRejectedValue(new AppError("web_people_search_disabled"));
    expect((await webPeopleRoute.GET(get("/api/v2/search/web-people?q=sam"))).status).toBe(503);
  });
});
