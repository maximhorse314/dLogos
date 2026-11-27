import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import listOrInvite from "@/pages/api/v2/admin/catalysts/index";
import updateOrRemove from "@/pages/api/v2/admin/catalysts/[id]";

jest.mock("@/lib/api/adminGate", () => ({ requireAdmin: jest.fn() }));
jest.mock("@/services/catalysts", () => ({
  inviteCatalyst: jest.fn(),
  listNominationCatalystInvites: jest.fn(),
  setCatalystClaimed: jest.fn(),
  removeCatalyst: jest.fn(),
}));
jest.mock("@/services/apify", () => ({ ApifyService: jest.fn(() => ({ getUserProfile: jest.fn() })) }));
jest.mock("@/services/profilePhotoService", () => ({ storeXPhoto: jest.fn() }));

import { requireAdmin } from "@/lib/api/adminGate";
import { inviteCatalyst, listNominationCatalystInvites, removeCatalyst, setCatalystClaimed } from "@/services/catalysts";

const POD = "d3000000-0000-4000-8000-000000000003";
const NOM = "d3000000-0000-4000-8000-000000000102";
const ok = (data: unknown, status = 200) => ({ status, body: { success: true, data, message: "ok", error: null } });
const serviceClient = { from: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  (requireAdmin as jest.Mock).mockResolvedValue({ adminEmail: "ops@dlogos.xyz", adminUserId: null, serviceClient });
});

describe("POST /api/v2/admin/catalysts", () => {
  it("creates an invite from a post on the service client", async () => {
    (inviteCatalyst as jest.Mock).mockResolvedValue(ok({ catalystId: "c1" }, 201));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      headers: { host: "dlogos.xyz", "x-forwarded-proto": "https" },
      body: { podcast_id: POD, nominee_profile_id: NOM, post_url: "https://x.com/mayawrites/status/1" },
    });
    await listOrInvite(req, res);
    expect(res._getStatusCode()).toBe(201);
    expect(inviteCatalyst).toHaveBeenCalledWith(
      serviceClient,
      { podcastId: POD, nomineeProfileId: NOM, postUrl: "https://x.com/mayawrites/status/1", handle: undefined, origin: "https://dlogos.xyz" },
      expect.objectContaining({ getTweet: expect.any(Function), storePhoto: expect.any(Function), getXProfile: expect.any(Function) }),
    );
  });

  it("needs a post or a handle", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { podcast_id: POD, nominee_profile_id: NOM },
    });
    await listOrInvite(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(res._getJSONData().error).toBe("invalid_invite");
    expect(inviteCatalyst).not.toHaveBeenCalled();
  });

  it("stops at the admin gate", async () => {
    (requireAdmin as jest.Mock).mockImplementation(async (_req, res) => {
      res.status(403).json({ success: false, error: "Admin access required" });
      return null;
    });
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      body: { podcast_id: POD, nominee_profile_id: NOM, handle: "@a" },
    });
    await listOrInvite(req, res);
    expect(res._getStatusCode()).toBe(403);
    expect(inviteCatalyst).not.toHaveBeenCalled();
  });
});

describe("GET /api/v2/admin/catalysts", () => {
  it("lists a nomination's invited and championing catalysts", async () => {
    (listNominationCatalystInvites as jest.Mock).mockResolvedValue(ok({ catalysts: [] }));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "GET",
      query: { podcast_id: POD, nominee_profile_id: NOM },
    });
    await listOrInvite(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(listNominationCatalystInvites).toHaveBeenCalledWith(serviceClient, { podcastId: POD, nomineeProfileId: NOM });
  });
});

describe("PATCH/DELETE /api/v2/admin/catalysts/[id]", () => {
  const ID = "d3000000-0000-4000-8000-00000000c001";

  it("marks a catalyst claimed", async () => {
    (setCatalystClaimed as jest.Mock).mockResolvedValue(ok({ catalystId: ID, claimed: true }));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "PATCH", query: { id: ID }, body: { claimed: true } });
    await updateOrRemove(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(setCatalystClaimed).toHaveBeenCalledWith(serviceClient, ID, true);
  });

  it("removes a catalyst", async () => {
    (removeCatalyst as jest.Mock).mockResolvedValue(ok({ catalystId: ID }));
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "DELETE", query: { id: ID } });
    await updateOrRemove(req, res);
    expect(res._getStatusCode()).toBe(200);
    expect(removeCatalyst).toHaveBeenCalledWith(serviceClient, ID);
  });

  it("refuses a malformed id", async () => {
    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "DELETE", query: { id: "nope" } });
    await updateOrRemove(req, res);
    expect(res._getStatusCode()).toBe(400);
    expect(removeCatalyst).not.toHaveBeenCalled();
  });
});
