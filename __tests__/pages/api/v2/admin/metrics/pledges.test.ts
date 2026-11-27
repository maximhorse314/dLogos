import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/metrics/pledges";

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({
  requireAdmin: jest.fn(),
}));

jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (error: string, message?: string) => ({
    success: false,
    error,
    message,
    data: null,
  }),
}));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";

describe("GET /api/v2/admin/metrics/pledges", () => {
  const rpc = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (requireAdmin as jest.Mock).mockResolvedValue({
      adminEmail: "admin@dlogos.xyz",
      serviceClient: { rpc },
    });
  });

  function request() {
    return createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  }

  it("stops when the canonical admin gate refuses", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = request();

    await handler(req, res);

    expect(rpc).not.toHaveBeenCalled();
    expect(res._getData()).toBe("");
  });

  it("serves amount and pledge-row count from one aggregate RPC call", async () => {
    rpc.mockResolvedValue({
      data: [{ total_fans: "3", total_amount_cents: "123450", total_pledges: "4" }],
      error: null,
    });
    const { req, res } = request();

    await handler(req, res);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_recent_pledge_totals");
    expect(res._getStatusCode()).toBe(200);
    expect(JSON.parse(res._getData()).data).toEqual({
      totalAmountCents: 123450,
      totalPledges: 4,
    });
  });

  it("fails closed when the migration-backed pledge count is absent", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({
      data: [{ total_fans: "3", total_amount_cents: "123450" }],
      error: null,
    });
    const { req, res } = request();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData()).error).toBe("admin_pledge_metrics_read_failed");
    expect(errorSpy).toHaveBeenCalledWith("[admin metrics] pledge totals read failed", expect.any(Error));
    errorSpy.mockRestore();
  });

  it("does not turn an RPC failure into authoritative-looking zeroes", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    const { req, res } = request();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(JSON.parse(res._getData()).data).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith("[admin metrics] pledge totals read failed", {
      message: "database unavailable",
    });
    errorSpy.mockRestore();
  });
});
