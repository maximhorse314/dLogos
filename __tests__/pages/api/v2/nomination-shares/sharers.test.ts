import handler from "@/legacy/to-port/api/v2/nomination-shares/sharers";
import { createMocks } from "node-mocks-http";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

const rpc = jest.fn().mockResolvedValue({
  data: [
    {
      sharer_id: null,
      sharer_email: "a@b.com",
      anon_id: null,
      display_name: null,
      platforms: ["x"],
      share_count: 2,
      first_shared_at: "2026-06-10",
    },
  ],
  error: null,
});

// Admin gate returns { adminEmail, serviceClient } on success. The handler must
// use gate.serviceClient for the RPC (the endpoint returns PII → admin-only).
jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(),
}));
const mockRequireAdmin = requireAdmin as jest.Mock;

beforeEach(() => {
  rpc.mockClear();
  mockRequireAdmin.mockReset();
  mockRequireAdmin.mockResolvedValue({ adminEmail: "admin@dlogos.xyz", serviceClient: { rpc } });
});

it("returns sharers for a campaign (admin)", async () => {
  const { req, res } = createMocks({
    method: "GET",
    query: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@richardheart",
    },
  });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(200);
  expect(rpc).toHaveBeenCalledWith("get_campaign_sharers", {
    p_podcast_id: "11111111-1111-1111-1111-111111111111",
    p_x_handle: "@richardheart",
  });
  const json = JSON.parse(res._getData());
  expect(json.data.sharers).toHaveLength(1);
});

it("bails (no RPC) when the admin gate rejects the caller", async () => {
  // requireAdmin sends its own 401/403 and returns null for non-admins.
  mockRequireAdmin.mockResolvedValue(null);
  const { req, res } = createMocks({
    method: "GET",
    query: {
      podcast_id: "11111111-1111-1111-1111-111111111111",
      x_handle: "@richardheart",
    },
  });
  await handler(req as any, res as any);
  expect(rpc).not.toHaveBeenCalled();
});

it("400s when podcast_id or x_handle missing", async () => {
  const { req, res } = createMocks({
    method: "GET",
    query: { podcast_id: "11111111-1111-1111-1111-111111111111" },
  });
  await handler(req as any, res as any);
  expect(res._getStatusCode()).toBe(400);
});
