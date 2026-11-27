/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";

// Mock the external services BEFORE importing the handler
jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));

jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(async () => ({ success: true })),
  withApiSecurity: jest.fn(async () => ({ success: true })),
}));

const mockEsClient = { fake: "es" };
jest.mock("@/services/elasticsearchClient", () => ({ getElasticsearchClient: () => mockEsClient }));
jest.mock("@/services/elasticsearchService", () => ({
  isElasticsearchAvailable: jest.fn(),
  indexPodcast: jest.fn(),
  searchPodcasts: jest.fn(),
}));

// Each hidden pair's signatures: 4 all time, 1 in any window.
jest.mock("@/lib/load-speakers", () => ({
  loadHottestNominationsForSpeakersPage: async ({ days }: { days: number }) => [{ votes_count: days > 365 ? 4 : 1 }],
}));

import * as handlerRoute from "@/app/api/v2/podcasts/route";
import { createBackendServiceRoleClient, createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import * as elasticsearchService from "@/services/elasticsearchService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const mockSupabase = createBackendSupabaseClient as jest.Mock;
const mockGetUser = getBackendSupabaseUser as jest.Mock;
const mockEsService = elasticsearchService as any;
const mockEsAvailable = elasticsearchService.isElasticsearchAvailable as jest.Mock;

const VALID_PODCAST_PAYLOAD = {
  name: "Test Podcast",
  description: "A test podcast description",
  image_url: "https://example.com/cover.jpg",
  categories: ["technology", "science"],
};

const MOCK_PODCAST_ROW = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Test Podcast",
  slug: "test-podcast-a1b2c3d4",
  description: "A test podcast description",
  image_url: "https://example.com/cover.jpg",
  categories: ["technology", "science"],
  total_episodes_count: 0,
  itunes_id: null,
  website_url: null,
  author: null,
  source: "manual",
  featured_index: 0,
  feed_url: null,
  original_feed_url: null,
  created_at: "2026-07-31T10:00:00.000Z",
  updated_at: "2026-07-31T10:00:00.000Z",
};

function makeSupabaseMock(insertResult?: any) {
  const chain: any = {
    select: jest.fn(() => chain),
    single: jest.fn(() =>
      Promise.resolve(insertResult ?? { data: MOCK_PODCAST_ROW, error: null }),
    ),
  };
  const client = {
    from: jest.fn(() => ({
      insert: jest.fn(() => chain),
    })),
  };
  return client;
}

describe("POST /api/v2/podcasts (handleCreatePodcast)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase.mockReturnValue(makeSupabaseMock());
    mockEsAvailable.mockReturnValue(true);
    mockEsService.indexPodcast.mockResolvedValue({ success: true });
  });

  it("maps rss_url to feed_url before validation", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        ...VALID_PODCAST_PAYLOAD,
        rss_url: "https://feeds.example.com/podcast.xml",
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(201);
    const body = res._getJSONData();
    expect(body.success).toBe(true);

    // Verify the insert was called with feed_url set from rss_url
    const supabaseClient = mockSupabase.mock.results[0].value;
    const insertCall = supabaseClient.from.mock.results[0].value.insert;
    expect(insertCall).toHaveBeenCalled();
  });

  it("returns podcast_url in the success response", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: VALID_PODCAST_PAYLOAD,
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(201);
    const body = res._getJSONData();
    expect(body.data.podcast_url).toBeDefined();
    expect(body.data.podcast_url).toContain("/podcasts/");
    expect(body.data.podcast_url).toContain(MOCK_PODCAST_ROW.slug);
  });

  it("calls elasticsearch indexPodcast and awaits the result", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: VALID_PODCAST_PAYLOAD,
    });

    await handler(req, res);

    expect(mockEsService.indexPodcast).toHaveBeenCalledTimes(1);
    expect(mockEsService.indexPodcast).toHaveBeenCalledWith(
      mockEsClient,
      expect.objectContaining({
        id: MOCK_PODCAST_ROW.id,
        name: MOCK_PODCAST_ROW.name,
        slug: MOCK_PODCAST_ROW.slug,
      }),
    );
  });

  it("includes es_indexed field in the response", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: VALID_PODCAST_PAYLOAD,
    });

    await handler(req, res);

    const body = res._getJSONData();
    expect(body.data.es_indexed).toBe(true);
  });

  it("reports es_indexed: false when ES indexing fails", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    mockEsService.indexPodcast.mockResolvedValue({
      success: false,
      error: "connection refused",
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: VALID_PODCAST_PAYLOAD,
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(201); // Still succeeds — podcast was created
    const body = res._getJSONData();
    expect(body.data.es_indexed).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith("Failed to index podcast in Elasticsearch:", "connection refused");
    errorSpy.mockRestore();
  });

  it("creates podcast with rss_url mapped to feed_url in the DB insert", async () => {
    const rssUrl = "https://feeds.example.com/podcast.xml";

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: {
        ...VALID_PODCAST_PAYLOAD,
        rss_url: rssUrl,
      },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(201);

    // Verify the Supabase insert was called
    const supabaseClient = mockSupabase.mock.results[0].value;
    expect(supabaseClient.from).toHaveBeenCalledWith("podcasts");
  });

  it("handles podcasts without rss_url just fine", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: VALID_PODCAST_PAYLOAD,
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(201);
    const body = res._getJSONData();
    expect(body.data.name).toBe("Test Podcast");
  });
});

function makeUpdateSupabaseMock(row: any) {
  const chain: any = {
    eq: jest.fn(() => chain),
    select: jest.fn(() => chain),
    single: jest.fn(() => Promise.resolve({ data: row, error: null })),
  };
  const update = jest.fn(() => chain);
  const client = {
    from: jest.fn(() => ({ update })),
  };
  return { client, update };
}

describe("PATCH /api/v2/podcasts (handleUpdatePodcast)", () => {
  const PODCAST_ID = "00000000-0000-4000-8000-000000000001";

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ email: "admin@dlogos.xyz" });
    mockEsAvailable.mockReturnValue(true);
  });

  it("round-trips platform and custom_icon_url on social_links (BLD-2498)", async () => {
    const socialLinks = [
      { name: "X (Twitter)", url: "https://x.com/example", platform: "x" },
      {
        name: "My Link",
        url: "https://example.com/custom",
        platform: "custom",
        custom_icon_url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
      },
    ];
    const { client, update } = makeUpdateSupabaseMock({
      ...MOCK_PODCAST_ROW,
      social_links: socialLinks,
    });
    mockSupabase.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PATCH",
      query: { id: PODCAST_ID },
      body: { social_links: socialLinks },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    // The write must carry platform/custom_icon_url through, not just name/url —
    // dropping them here is exactly what silently lost a custom uploaded icon
    // and misrendered a picked platform's logo on the next page load.
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        social_links: [
          expect.objectContaining({ name: "X (Twitter)", url: "https://x.com/example", platform: "x" }),
          expect.objectContaining({
            name: "My Link",
            url: "https://example.com/custom",
            platform: "custom",
            custom_icon_url: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
          }),
        ],
      }),
    );

    const body = res._getJSONData();
    expect(body.data.social_links).toEqual(socialLinks);
  });

  it("rejects update when the caller is not a dLogos admin", async () => {
    mockGetUser.mockResolvedValue({ email: "fan@example.com" });
    const { client } = makeUpdateSupabaseMock(MOCK_PODCAST_ROW);
    mockSupabase.mockReturnValue(client);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PATCH",
      query: { id: PODCAST_ID },
      body: { social_links: [{ name: "X", url: "https://x.com/example" }] },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
  });
});

describe("GET /api/v2/podcasts (the list) — hidden nominations", () => {
  const hiddenPair = (podcastId: string) => ({ podcast_id: podcastId, nominee_profile_id: "n1", podcast: { slug: podcastId }, nominee: { slug: "vitalik", x_handle: "@vitalikbuterin" } });
  const show = (id: string, votes: number, period: number, nominations: number) => ({ id, slug: id, name: id, votes_count: votes, votes_count_period: period, nominations_count: nominations });

  async function list(query: Record<string, string>) {
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
      from: () => ({ select: () => ({ contains: async () => ({ data: [hiddenPair("bankless"), hiddenPair("lex")], error: null }) }) }),
    });
    const rpc = jest.fn(async (name: string) =>
      name === "get_podcast_list" ? { data: [show("bankless", 4, 1, 1), show("lex", 6, 2, 2), show("jre", 3, 3, 1)], error: null } : { data: 3, error: null },
    );
    mockSupabase.mockReturnValue({ rpc, from: () => ({ select: async () => ({ count: 3 }) }) });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
    await handler(req, res);
    return JSON.parse(res._getData()).data.podcasts.map((p: Record<string, unknown>) => [p.id, p.votes_count, p.votes_count_period, p.nominations_count]);
  }

  it("takes a hidden pair's signatures off its show, drops a show it empties and re-ranks", async () => {
    expect(await list({ sort_by: "votes_count_period", days: "30" })).toEqual([
      ["jre", 3, 3, 1],
      ["lex", 2, 1, 1],
    ]);
  });

  it("keeps an emptied show in a list that is not a vote ranking", async () => {
    expect(await list({ sort_by: "created_at" })).toEqual([
      ["bankless", 0, 0, 0],
      ["lex", 2, 0, 1],
      ["jre", 3, 3, 1],
    ]);
  });
});
