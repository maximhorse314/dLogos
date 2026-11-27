import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/podcasts/index";

/**
 * /api/v2/admin/podcasts: /admin's podcast writes. POST (Add New Podcast) is admins only; the old
 * `/api/v2/podcasts` POST had no gate. The request shape is unchanged (`rss_url` maps to
 * `feed_url`) and the reply carries `podcast_url` for the "Podcast added!" toast.
 */

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/services/elasticsearchClient", () => ({ getElasticsearchClient: () => null }));
jest.mock("@/services/elasticsearchService", () => ({
  indexPodcast: jest.fn(),
  isElasticsearchAvailable: () => false,
}));

const mockInsert = jest.fn();
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: () => ({
    from: () => ({ insert: (rows: unknown) => ({ select: () => ({ single: () => mockInsert(rows) }) }) }),
  }),
  getBackendSupabaseUser: jest.fn(),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const BODY = {
  name: "The Test Show",
  description: "A show for tests.",
  image_url: "https://example.com/art.png",
  itunes_id: "12345",
  rss_url: "https://example.com/feed.xml",
  website_url: null,
  total_episodes_count: 10,
  author_name: null,
  author_email: null,
  categories: ["Technology"],
};

function post(body: unknown = BODY) {
  return createMocks<NextApiRequest, NextApiResponse>({ method: "POST" as RequestMethod, body: body as never });
}

describe("POST /api/v2/admin/podcasts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireAdmin as jest.Mock).mockResolvedValue({ adminEmail: "ops@dlogos.xyz", adminUserId: null, serviceClient: {} });
  });

  it("creates nothing when the admin gate refuses", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = post();
    await handler(req, res);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("creates the podcast from the modal's payload and answers its page URL", async () => {
    mockInsert.mockResolvedValue({
      data: { id: "p1", name: BODY.name, slug: "the-test-show", description: BODY.description, image_url: BODY.image_url, total_episodes_count: 10, itunes_id: 12345, categories: BODY.categories, source: "manual" },
      error: null,
    });
    const { req, res } = post();
    await handler(req, res);

    expect(res._getStatusCode()).toBe(201);
    const [row] = mockInsert.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(row).toMatchObject({ name: BODY.name, feed_url: BODY.rss_url, original_feed_url: BODY.rss_url, source: "manual" });
    const json = res._getJSONData();
    expect(json.success).toBe(true);
    expect(json.data.podcast_url).toMatch(/\/podcasts\/the-test-show$/);
  });

  describe("the podcast URL names the environment the admin is on", () => {
    const env = { base: process.env.NEXT_PUBLIC_BASE_URL, site: process.env.NEXT_PUBLIC_SITE_URL };
    afterEach(() => {
      process.env.NEXT_PUBLIC_BASE_URL = env.base;
      process.env.NEXT_PUBLIC_SITE_URL = env.site;
    });
    const created = () =>
      mockInsert.mockResolvedValue({ data: { id: "p1", name: BODY.name, slug: "the-test-show", source: "manual" }, error: null });

    it("uses the base URL env, never the canonical production site URL", async () => {
      process.env.NEXT_PUBLIC_SITE_URL = "https://dlogos.xyz";
      process.env.NEXT_PUBLIC_BASE_URL = "https://testnet.dlogos.xyz/";
      created();
      const { req, res } = post();
      await handler(req, res);
      expect(res._getJSONData().data.podcast_url).toBe("https://testnet.dlogos.xyz/podcasts/the-test-show");
    });

    it("falls back to the request's own origin (a preview) when the base URL env is unset", async () => {
      process.env.NEXT_PUBLIC_SITE_URL = "https://dlogos.xyz";
      delete process.env.NEXT_PUBLIC_BASE_URL;
      created();
      const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
        method: "POST" as RequestMethod,
        body: BODY as never,
        headers: { host: "dlogos-git-fix-dlogos.vercel.app", "x-forwarded-proto": "https" },
      });
      await handler(req, res);
      expect(res._getJSONData().data.podcast_url).toBe("https://dlogos-git-fix-dlogos.vercel.app/podcasts/the-test-show");
    });
  });

  it("refuses a duplicate iTunes ID with a 400", async () => {
    mockInsert.mockResolvedValue({ data: null, error: { code: "23505", details: "Key (itunes_id)=(12345) already exists." } });
    const { req, res } = post();
    await handler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("A podcast with this iTunes ID already exists");
  });

  it("refuses a duplicate slug with a 400", async () => {
    mockInsert.mockResolvedValue({ data: null, error: { code: "23505", details: "Key (slug)=(the-test-show) already exists." } });
    const { req, res } = post();
    await handler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("A podcast with this slug already exists");
  });

  it("refuses an invalid payload with a 400 and writes nothing", async () => {
    const { req, res } = post({ name: "" });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
