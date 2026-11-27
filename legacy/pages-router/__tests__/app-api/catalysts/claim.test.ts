import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import handler from "@/pages/api/v2/catalysts/claim";

jest.mock("@/utils/apiSecurity", () => ({ withApiSecurity: jest.fn() }));
jest.mock("@/services/backendAuthService", () => ({
  getBackendSupabaseUser: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/services/catalysts", () => ({ claimCatalystInvites: jest.fn() }));

import { withApiSecurity } from "@/utils/apiSecurity";
import { createBackendServiceRoleClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { claimCatalystInvites } from "@/services/catalysts";

const ME = "11111111-1111-4111-8111-111111111111";

function serviceClientWith(profile: { id: string } | null) {
  const chain: any = {
    select: () => chain,
    eq: jest.fn(() => chain),
    maybeSingle: () => Promise.resolve({ data: profile, error: null }),
  };
  return { from: jest.fn(() => chain), chain };
}

async function post(body: Record<string, unknown> = {}) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "POST", body });
  await handler(req, res);
  return { status: res._getStatusCode(), json: res._getJSONData() };
}

beforeEach(() => {
  jest.clearAllMocks();
  (withApiSecurity as jest.Mock).mockResolvedValue({ success: true });
});

it("refuses a session with no X account linked, before touching any data", async () => {
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue({
    id: "u1",
    // Editable metadata claiming a handle must not be enough.
    user_metadata: { user_name: "mayawrites" },
    identities: [{ provider: "email", identity_data: {} }],
  });
  const { status, json } = await post();
  expect(status).toBe(403);
  expect(json.error).toBe("x_required");
  expect(json.message).toMatch(/Sign in with X/);
  expect(claimCatalystInvites).not.toHaveBeenCalled();
});

it("asks for sign-in when there is no Supabase session", async () => {
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue(null);
  const { status, json } = await post();
  expect(status).toBe(401);
  expect(json.error).toBe("x_sign_in_required");
});

it("claims with the identity X verified and the caller's own profile, ignoring the body", async () => {
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue({
    id: "u1",
    identities: [{ provider: "twitter", identity_data: { user_name: "MayaWrites", provider_id: "4242" } }],
  });
  const service = serviceClientWith({ id: ME, x_handle: "@mayawrites" } as any);
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(service);
  (claimCatalystInvites as jest.Mock).mockResolvedValue({
    status: 200,
    body: { success: true, data: { handle: "@mayawrites", pagePath: "/c/mayawrites", nominations: [] }, message: "ok", error: null },
  });

  const { status, json } = await post({ handle: "@someoneelse", profileId: "attacker" });
  expect(status).toBe(200);
  expect(json.data.handle).toBe("@mayawrites");
  expect(service.chain.eq).toHaveBeenCalledWith("supabase_user_id", "u1");
  expect(claimCatalystInvites).toHaveBeenCalledWith(service, {
    identity: { handle: "@mayawrites", xUserId: "4242" },
    profileId: ME,
    profileHandle: "@mayawrites",
  });
});

it("asks the person to finish signing in when their profile does not exist yet", async () => {
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue({
    id: "u1",
    identities: [{ provider: "twitter", identity_data: { user_name: "mayawrites" } }],
  });
  (createBackendServiceRoleClient as jest.Mock).mockReturnValue(serviceClientWith(null));
  const { status, json } = await post();
  expect(status).toBe(409);
  expect(json.error).toBe("profile_missing");
  expect(claimCatalystInvites).not.toHaveBeenCalled();
});

it("only accepts POST", async () => {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET" });
  await handler(req, res);
  expect(res._getStatusCode()).toBe(405);
});
