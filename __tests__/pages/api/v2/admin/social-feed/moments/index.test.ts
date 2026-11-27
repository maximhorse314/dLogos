import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/social-feed/moments/index";

const momentInsert = jest.fn((..._args: any[]) => ({ select: () => ({ single: () => Promise.resolve({ data: { id: "m-1" }, error: null }) }) }));
const catalystUpsert = jest.fn(() => Promise.resolve({ error: null }));
const fromMock = jest.fn((t: string) => {
  if (t === "podcasts") return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { id: "pod-1" }, error: null }) }) }) };
  if (t === "campaign_social_moments") return { insert: momentInsert };
  if (t === "nomination_catalysts") return { upsert: catalystUpsert };
  return {};
});
jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(() => Promise.resolve({ adminEmail: "admin@dlogos.xyz", serviceClient: { from: fromMock } })),
}));

describe("POST /api/v2/admin/social-feed/moments", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a generic manual moment", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { momentType: "generic", podcastSlug: "jre", xHandle: "saylor", headline: "Sponsor joined", body: "Acme is in." },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    const inserted = momentInsert.mock.calls[0][0];
    expect(inserted).toMatchObject({ moment_type: "generic", source: "manual", podcast_id: "pod-1", x_handle: "saylor" });
    expect(inserted.moment_key).toMatch(/^manual:/);
    expect(inserted.payload).toMatchObject({ headline: "Sponsor joined", body: "Acme is in." });
    expect(catalystUpsert).not.toHaveBeenCalled();
  });

  it("creates a catalyst moment and optionally adds to nomination_catalysts", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { momentType: "catalyst", podcastSlug: "jre", xHandle: "saylor", name: "Balaji", descriptor: "Investor", alsoAddToCatalysts: true },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(momentInsert.mock.calls[0][0]).toMatchObject({ moment_type: "catalyst", source: "manual" });
    expect(catalystUpsert).toHaveBeenCalled();
  });
});
