import { createMocks, RequestMethod } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/legacy/to-port/api/v2/admin/pledges/beneficiaries/index";

/**
 * /api/v2/admin/pledges/beneficiaries is the HTTP shell over `services/pledges/beneficiaryAdmin`
 * (the same writer the Admin Hub's Causes actions call): the gate, which service each method
 * reaches with what, and the envelope and status of its answer. The assignment rules themselves
 * (tiers, freeze, eligibility, snapshots) are the service's, tested on PGlite
 * (services/__tests__/pglite/pledgeBeneficiary.pglite.ts).
 */

jest.mock("@/admin-legacy/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/admin-legacy/lib/pledging/http", () => ({ getAuthenticatedProfileId: jest.fn() }));
jest.mock("@/services/pledges/beneficiaryAdmin", () => ({
  listBeneficiaryAssignments: jest.fn(),
  removeBeneficiary: jest.fn(),
  assignBeneficiary: jest.fn(),
}));
const mockDb = { db: true };
jest.mock("@/db/client", () => ({ getDb: async () => mockDb }));
jest.mock("@/lib/errors/report", () => ({ reportError: jest.fn(), logEvent: jest.fn() }));

import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { getAuthenticatedProfileId } from "@/admin-legacy/lib/pledging/http";
import { assignBeneficiary, listBeneficiaryAssignments, removeBeneficiary } from "@/services/pledges/beneficiaryAdmin";
import { AppError } from "@/lib/errors";

const PODCAST_ID = "00000000-0000-4000-8000-000000000301";
const NOMINEE_ID = "00000000-0000-4000-8000-000000000201";
const ORG_ID = "00000000-0000-4000-8000-000000000101";

function request(method: string, init: { query?: Record<string, string>; body?: unknown } = {}) {
  return createMocks<NextApiRequest, NextApiResponse>({ method: method as RequestMethod, query: init.query, body: init.body as never });
}

describe("/api/v2/admin/pledges/beneficiaries", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireAdmin as jest.Mock).mockResolvedValue({ adminEmail: "ops@dlogos.xyz", serviceClient: {} });
    (getAuthenticatedProfileId as jest.Mock).mockResolvedValue("admin-profile-id");
  });

  it("does nothing at all when the admin gate refuses", async () => {
    (requireAdmin as jest.Mock).mockResolvedValue(null);
    const { req, res } = request("GET", { query: { podcast_id: PODCAST_ID } });
    await handler(req, res);
    expect(listBeneficiaryAssignments).not.toHaveBeenCalled();
    expect(assignBeneficiary).not.toHaveBeenCalled();
    expect(removeBeneficiary).not.toHaveBeenCalled();
  });

  it("GET lists the scope's assignments on the Drizzle db", async () => {
    (listBeneficiaryAssignments as jest.Mock).mockResolvedValue({ rows: [] });
    const { req, res } = request("GET", { query: { podcast_id: PODCAST_ID, nominee_profile_id: NOMINEE_ID } });
    await handler(req, res);
    expect(listBeneficiaryAssignments).toHaveBeenCalledWith(mockDb, { podcastId: PODCAST_ID, nomineeProfileId: NOMINEE_ID });
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toMatchObject({ success: true, data: { rows: [] }, error: null });
  });

  it("POST assigns with the admin's profile id for attribution", async () => {
    const body = { podcast_id: PODCAST_ID, nominee_profile_id: NOMINEE_ID, organization_id: ORG_ID };
    (assignBeneficiary as jest.Mock).mockResolvedValue({ assignment: { id: "a1" }, created: true, organization: { id: ORG_ID } });
    const { req, res } = request("POST", { body });
    await handler(req, res);
    expect(assignBeneficiary).toHaveBeenCalledWith(mockDb, { body, adminProfileId: "admin-profile-id" });
    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData()).toMatchObject({ success: true, message: "Beneficiary saved.", data: { created: true } });
  });

  it("POST still assigns when the admin's profile id cannot be derived (attribution is best-effort)", async () => {
    (getAuthenticatedProfileId as jest.Mock).mockRejectedValue(new Error("no profile"));
    (assignBeneficiary as jest.Mock).mockResolvedValue({ assignment: {}, created: false, organization: {} });
    const { req, res } = request("POST", { body: { podcast_id: PODCAST_ID } });
    await handler(req, res);
    expect(assignBeneficiary).toHaveBeenCalledWith(mockDb, { body: { podcast_id: PODCAST_ID }, adminProfileId: null });
    expect(res._getStatusCode()).toBe(200);
  });

  it("DELETE removes through the service", async () => {
    (removeBeneficiary as jest.Mock).mockResolvedValue({ removed: "a1" });
    const { req, res } = request("DELETE", { body: { id: "a1" } });
    await handler(req, res);
    expect(removeBeneficiary).toHaveBeenCalledWith(mockDb, { id: "a1" });
    expect(res._getJSONData()).toMatchObject({ success: true, data: { removed: "a1" }, message: "Beneficiary removed." });
  });

  it("answers a refusal with the registry's status and code, never its details", async () => {
    (assignBeneficiary as jest.Mock).mockRejectedValue(new AppError("invalid_input", { details: { issues: ["organization_id: Required"] } }));
    const { req, res } = request("POST", { body: {} });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData()).toMatchObject({ success: false, error: "invalid_input", data: null });
    expect(JSON.stringify(res._getJSONData())).not.toContain("organization_id: Required");
  });

  it("answers an unexpected failure as internal (500) without leaking it", async () => {
    (listBeneficiaryAssignments as jest.Mock).mockRejectedValue(new Error("connection reset by peer"));
    const { req, res } = request("GET", { query: { podcast_id: PODCAST_ID } });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(500);
    expect(res._getJSONData()).toMatchObject({ success: false, error: "internal" });
    expect(JSON.stringify(res._getJSONData())).not.toContain("connection reset");
  });
});
