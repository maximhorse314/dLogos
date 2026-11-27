import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/social-feed/moments/[id]";

const upsertMock = jest.fn((..._args: any[]) => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "ov-1", status: "shared" }, error: null }) }) }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_moments") return { upsert: upsertMock };
  return {};
});
jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("PATCH /api/v2/admin/social-feed/moments/[id]", () => {
  beforeEach(() => jest.clearAllMocks());
  it("upserts the overlay by moment_key and sets shared_at when status=shared", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PATCH",
      query: { id: encodeURIComponent("milestone:200") },
      body: { podcastSlug: "jre", xHandle: "saylor", momentKey: "milestone:200", momentType: "milestone", status: "shared", draftText: "Big news" },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const row = upsertMock.mock.calls[0][0];
    expect(row).toMatchObject({ podcast_id: "pod-1", x_handle: "saylor", moment_key: "milestone:200", moment_type: "milestone", status: "shared", draft_text: "Big news" });
    expect(typeof row.shared_at).toBe("string");
  });
});
