import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/social-feed/config";

const upsertMock = jest.fn((..._args: any[]) => ({ select: () => ({ single: () => Promise.resolve({ data: { milestone_start: 300, milestone_interval: 150 }, error: null }) }) }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_feed_config") return { upsert: upsertMock };
  return {};
});
jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("PUT /api/v2/admin/social-feed/config", () => {
  beforeEach(() => jest.clearAllMocks());
  it("upserts milestone settings and returns them", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      body: { podcastSlug: "jre", xHandle: "@Saylor", milestoneStart: 300, milestoneInterval: 150 },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const body = JSON.parse(res._getData());
    expect(body.data).toEqual({ milestoneStart: 300, milestoneInterval: 150 });
    expect(upsertMock.mock.calls[0][0]).toMatchObject({ x_handle: "saylor", podcast_id: "pod-1" });
  });
});
