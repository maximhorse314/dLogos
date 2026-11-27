/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/utils/authServer", () => ({
  getAllAuthUserProfileId: jest.fn().mockResolvedValue("requester-profile-id"),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));
jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: () => true,
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));

import {
  createBackendSupabaseClient,
  createBackendServiceRoleClient,
} from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

// All IDs must be valid UUIDs to pass QuerySchema validation
const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
const SIG_ID     = "00000000-0000-4000-8000-000000000003";
const PROFILE_ID = "00000000-0000-4000-8000-000000000002";

const fakeProfile = {
  id: PROFILE_ID,
  slug: "elon-musk",
  x_handle: "@elonmusk",
  first_name: "Elon",
  last_name: "Musk",
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

function buildNoopChain(): any {
  const chain: any = {};
  chain.select   = jest.fn(() => chain);
  chain.eq       = jest.fn(() => chain);
  chain.update   = jest.fn(() => chain);
  chain.single   = jest.fn(async () => ({ data: null, error: null }));
  return chain;
}

/** Build a user-client that returns admin email + given sigData for signature lookup. */
function buildUserClient(sigData: Record<string, unknown> | null) {
  return {
    from: jest.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn(async () => ({ data: { email: "admin@dlogos.xyz" }, error: null })),
            })),
          })),
        };
      }
      // nomination_signatures — signature lookup
      const sigChain: any = {
        select: jest.fn(() => sigChain),
        eq: jest.fn(() => sigChain),
        single: jest.fn(async () => ({
          data: sigData,
          error: sigData ? null : { message: "Not found" },
        })),
      };
      return sigChain;
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue(fakeProfile);
});

// ── PUT: resolves nominee profile, scopes lookup by nominee_profile_id ────────

describe("PUT /comment — resolves nominee through profile", () => {
  it("404s when resolveNomineeIdentifier returns null", async () => {
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(null);
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(
      buildUserClient(null)
    );
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from: jest.fn() });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: "ghosthandle", signatureId: SIG_ID },
      body: { comment: "Great guest!" },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    expect(res._getJSONData().error).toMatch(/nominee not found/i);
  });

  it("scopes the signature lookup by nominee_profile_id (not ilike x_handle)", async () => {
    const sigData = { id: SIG_ID, podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID };

    // Track eq calls for the nomination_signatures chain
    const sigEqCalls: string[] = [];
    const sigChain: any = {
      select: jest.fn(() => sigChain),
      eq: jest.fn((field: string) => {
        sigEqCalls.push(field);
        return sigChain;
      }),
      single: jest.fn(async () => ({ data: sigData, error: null })),
    };

    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                single: jest.fn(async () => ({
                  data: { email: "admin@dlogos.xyz" },
                  error: null,
                })),
              })),
            })),
          };
        }
        return sigChain;
      }),
    });

    // Service role client — for the UPDATE in the PUT branch.
    // The handler awaits .update().eq().select("id") directly (no .single()).
    const updateChain: any = {
      update: jest.fn(() => updateChain),
      eq: jest.fn(() => updateChain),
      // .select("id") is the terminal — returns a thenable resolving to {data,error}
      select: jest.fn(async () => ({ data: [{ id: SIG_ID }], error: null })),
    };
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn(() => updateChain),
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "PUT",
      query: { id: PODCAST_ID, xHandle: "elonmusk", signatureId: SIG_ID },
      body: { comment: "Great guest!" },
    });

    await handler(req, res);

    // The signature lookup must use nominee_profile_id not ilike(x_handle)
    expect(sigEqCalls).toContain("nominee_profile_id");
    expect(sigEqCalls).not.toContain("x_handle");

    expect(res._getStatusCode()).toBe(200);
  });
});

// ── DELETE (admin clear comment): resolves nominee profile ────────────────────

describe("DELETE /comment — admin clears comment via profile resolution", () => {
  it("404s when resolveNomineeIdentifier returns null for unknown handle", async () => {
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(null);

    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                single: jest.fn(async () => ({
                  data: { email: "admin@dlogos.xyz" },
                  error: null,
                })),
              })),
            })),
          };
        }
        return buildNoopChain();
      }),
    });
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({ from: jest.fn(() => buildNoopChain()) });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: PODCAST_ID, xHandle: "ghosthandle", signatureId: SIG_ID },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    expect(res._getJSONData().error).toMatch(/nominee not found/i);
  });

  it("clears comment when nomination scoped by nominee_profile_id", async () => {
    const sigData = { id: SIG_ID, podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID };

    (createBackendSupabaseClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                single: jest.fn(async () => ({
                  data: { email: "admin@dlogos.xyz" },
                  error: null,
                })),
              })),
            })),
          };
        }
        return buildNoopChain();
      }),
    });

    // Track eq calls on the admin service client
    const adminEqCalls: string[] = [];
    let adminCallCount = 0;
    const adminSigFetch: any = {
      select: jest.fn(() => adminSigFetch),
      eq: jest.fn((field: string) => {
        adminEqCalls.push(field);
        return adminSigFetch;
      }),
      single: jest.fn(async () => ({ data: sigData, error: null })),
    };
    const adminSigUpdate: any = {
      update: jest.fn(() => adminSigUpdate),
      eq: jest.fn(() => adminSigUpdate),
      // Resolves as success (no error)
      then: jest.fn((resolve: (val: any) => void) => resolve({ error: null })),
    };

    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "nomination_signatures") {
          adminCallCount++;
          if (adminCallCount === 1) return adminSigFetch;
          return adminSigUpdate;
        }
        return buildNoopChain();
      }),
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: PODCAST_ID, xHandle: "elonmusk", signatureId: SIG_ID },
    });

    await handler(req, res);

    expect(adminEqCalls).toContain("nominee_profile_id");
    expect(adminEqCalls).not.toContain("x_handle");

    expect(res._getStatusCode()).toBe(200);
    expect(res._getJSONData().data.comment).toBeNull();
  });
});
