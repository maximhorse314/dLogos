import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/social-feed/index";

const rpcMock = jest.fn();
const fromMock = jest.fn();
const serviceClient = { rpc: rpcMock, from: fromMock };

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient })),
}));

function mockPodcastLookup(podcastId: string | null) {
  return {
    select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: podcastId ? { id: podcastId } : null, error: null }) }) }),
  };
}
function mockConfigLookup(row: any) {
  return {
    select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: row, error: null }) }) }) }),
  };
}
function mockOverlayLookup(rows: any[]) {
  return { select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: rows, error: null }) }) }) };
}

describe("GET /api/v2/admin/social-feed", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fromMock.mockImplementation((table: string) => {
      if (table === "podcasts") return mockPodcastLookup("pod-1");
      if (table === "campaign_social_feed_config") return mockConfigLookup(null);
      if (table === "campaign_social_moments") return mockOverlayLookup([
        { id: "ov-1", moment_key: "milestone:200", status: "shared", draft_text: "yay",
          card_template_id: null, card_props: null, shared_at: "2026-05-01T00:00:00Z",
          moment_type: "milestone", source: "auto", payload: null, occurred_at: null, created_at: "2026-05-01T00:00:00Z" },
        { id: "ov-2", moment_key: "manual:abc", status: "new", draft_text: null,
          card_template_id: null, card_props: null, shared_at: null,
          moment_type: "generic", source: "manual", payload: { headline: "Sponsor joined", body: "Acme" },
          occurred_at: "2026-05-02T00:00:00Z", created_at: "2026-05-02T00:00:00Z" },
      ]);
      return {};
    });
    rpcMock.mockResolvedValue({
      data: [
        { moment_type: "milestone", moment_key: "milestone:200", occurred_at: "2026-04-01T00:00:00Z",
          title: "200 votes reached", summary: "Passed 200.", payload: { threshold: 200, current_count: 240 } },
        { moment_type: "comment", moment_key: "comment:c1", occurred_at: "2026-04-05T00:00:00Z",
          title: "Jane commented", summary: "Need this!", payload: { comment: "Need this!" } },
      ],
      error: null,
    });
  });

  function call(query: Record<string, string>) {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
    return handler(req, res).then(() => res);
  }

  it("merges auto-events with overlay status and appends manual moments", async () => {
    const res = await call({ podcastSlug: "jre", xHandle: "saylor" });
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.success).toBe(true);
    const byKey = Object.fromEntries(body.data.moments.map((m: any) => [m.momentKey, m]));
    expect(byKey["milestone:200"].status).toBe("shared");
    expect(byKey["milestone:200"].draftText).toBe("yay");
    expect(byKey["comment:c1"].status).toBe("new");
    expect(byKey["manual:abc"]).toBeTruthy();
    expect(body.data.config).toEqual({ milestoneStart: 200, milestoneInterval: 100 });
  });

  it("filters by status when provided", async () => {
    const res = await call({ podcastSlug: "jre", xHandle: "saylor", status: "shared" });
    const body = JSON.parse(res._getData());
    expect(body.data.moments.every((m: any) => m.status === "shared")).toBe(true);
  });

  it("active filter excludes shared and dismissed", async () => {
    const res = await call({ podcastSlug: "jre", xHandle: "saylor", status: "active" });
    const body = JSON.parse(res._getData());
    expect(body.data.moments.every((m: any) => m.status === "new" || m.status === "drafted")).toBe(true);
    expect(body.data.moments.some((m: any) => m.momentKey === "milestone:200")).toBe(false); // shared, excluded
  });

  it("404s when the podcast slug does not resolve", async () => {
    fromMock.mockImplementation((t: string) => (t === "podcasts" ? mockPodcastLookup(null) : {}));
    const res = await call({ podcastSlug: "nope", xHandle: "saylor" });
    expect(res._getStatusCode()).toBe(404);
  });
});
