/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn(),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
  withApiSecurity: jest.fn(() => Promise.resolve({ success: true })),
}));
jest.mock("@/utils/apiHelpers", () => ({
  successResponse: (data: unknown) => ({ success: true, data, error: null }),
  errorResponse: (message: string) => ({ success: false, error: message, data: null }),
}));
jest.mock("@/utils/utils", () => ({
  ...jest.requireActual("@/utils/utils"),
  isDLogosEmail: () => false,
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
  createNominationSignature: jest.fn(),
}));
jest.mock("@/lib/nomination/hasSignedNomination", () => ({
  findSignerSignature: jest.fn(),
}));
// The already-signed answer carries the share alias (a service-role read); none here.
jest.mock("@/lib/urlAliases/readShareAlias", () => ({
  readNominationShareAlias: jest.fn(async () => null),
}));

import {
  createBackendSupabaseClient,
  getBackendSupabaseUser,
} from "@/services/backendAuthService";
import {
  createNominationSignature,
  resolveNomineeIdentifier,
} from "@/services/nomineeProfileService";
import { findSignerSignature } from "@/lib/nomination/hasSignedNomination";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const PODCAST_ID = "00000000-0000-4000-8000-000000000001";
const NOMINEE_PROFILE_ID = "00000000-0000-4000-8000-000000000002";
const OWNER_PROFILE_ID = "00000000-0000-4000-8000-000000000003";
const SIGNATURE_ID = "00000000-0000-4000-8000-000000000004";
const OWNER_EMAIL = "owner@example.com";
const VERIFIED_USER_ID = "supabase-owner";

const nomineeProfile = {
  id: NOMINEE_PROFILE_ID,
  slug: "guest-name",
  x_handle: "@guest",
  first_name: "Guest",
  last_name: "Name",
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
};

const existingSignature = {
  id: SIGNATURE_ID,
  invite_code: "INVITE1",
  signature_number: 7,
  signer_id: OWNER_PROFILE_ID,
  display_name: "Owner O.",
  is_public: true,
};

type SupabaseHarnessOptions = {
  verifiedProfileId?: string | null;
  emailProfileId?: string | null;
  listingUpdateError?: { message: string } | null;
};

function buildSupabaseHarness({
  verifiedProfileId = OWNER_PROFILE_ID,
  emailProfileId = OWNER_PROFILE_ID,
  listingUpdateError = null,
}: SupabaseHarnessOptions = {}) {
  const listingUpdates: Array<{ payload: unknown; id: string }> = [];

  const client = {
    from: jest.fn((table: string) => {
      if (table === "profiles") {
        return {
          select: jest.fn(() => ({
            eq: jest.fn((column: string) => ({
              single: jest.fn(async () => ({
                data:
                  (column === "supabase_user_id"
                    ? verifiedProfileId
                    : emailProfileId) === null
                    ? null
                    : {
                        id:
                          column === "supabase_user_id"
                            ? verifiedProfileId
                            : emailProfileId,
                      },
                error: null,
              })),
            })),
          })),
        };
      }

      if (table === "nomination_signatures") {
        return {
          update: jest.fn((payload: unknown) => ({
            eq: jest.fn(async (_column: string, id: string) => {
              listingUpdates.push({ payload, id });
              return { error: listingUpdateError };
            }),
          })),
        };
      }

      throw new Error(`Unexpected table in test: ${table}`);
    }),
  };

  return { client, listingUpdates };
}

function createPost(bodyOverrides: Record<string, unknown> = {}) {
  return createMocks<NextApiRequest, NextApiResponse>({
    method: "POST",
    query: { id: PODCAST_ID, xHandle: "guest-name" },
    body: {
      first_name: "Owner",
      last_name: "Person",
      email: OWNER_EMAIL,
      display_name: "Anonymous",
      is_public: false,
      sync_existing_listing: true,
      ...bodyOverrides,
    },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue(nomineeProfile);
  (getBackendSupabaseUser as jest.Mock).mockResolvedValue({
    id: VERIFIED_USER_ID,
    email: OWNER_EMAIL,
  });
});

describe("POST /signatures — pledge-only existing listing synchronization", () => {
  it("rejects an unauthenticated synchronization before probing or writing", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (getBackendSupabaseUser as jest.Mock).mockResolvedValue(null);
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(401);
    expect(res._getJSONData().error).toMatch(/verify your email/i);
    expect(findSignerSignature).not.toHaveBeenCalled();
    expect(listingUpdates).toEqual([]);
    expect(createNominationSignature).not.toHaveBeenCalled();
  });

  it("rejects when the verified email does not match the requested vote owner", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (getBackendSupabaseUser as jest.Mock).mockResolvedValue({
      id: VERIFIED_USER_ID,
      email: "someone-else@example.com",
    });
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(res._getJSONData().error).toMatch(/another profile/i);
    expect(findSignerSignature).not.toHaveBeenCalled();
    expect(listingUpdates).toEqual([]);
  });

  it("updates an owner's existing vote and returns the persisted listing choice", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (findSignerSignature as jest.Mock).mockResolvedValue(existingSignature);
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(listingUpdates).toEqual([
      {
        id: SIGNATURE_ID,
        payload: {
          signer_id: OWNER_PROFILE_ID,
          display_name: "Anonymous",
          is_public: false,
        },
      },
    ]);
    expect(res._getJSONData().data).toEqual(
      expect.objectContaining({
        id: SIGNATURE_ID,
        display_name: "Anonymous",
        is_public: false,
        already_signed: true,
      })
    );
    expect(findSignerSignature).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        identity: { profileId: OWNER_PROFILE_ID, email: OWNER_EMAIL },
      }),
      expect.any(String)
    );
    expect(createNominationSignature).not.toHaveBeenCalled();
  });

  it("refuses to rewrite a signature already linked to another profile", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (findSignerSignature as jest.Mock).mockResolvedValue({
      ...existingSignature,
      signer_id: "00000000-0000-4000-8000-000000000099",
    });
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(403);
    expect(res._getJSONData().error).toMatch(/another profile/i);
    expect(listingUpdates).toEqual([]);
    expect(createNominationSignature).not.toHaveBeenCalled();
  });

  it("keeps ordinary idempotence read-only and returns the stored listing", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (findSignerSignature as jest.Mock).mockResolvedValue(existingSignature);
    const { req, res } = createPost({ sync_existing_listing: undefined });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(getBackendSupabaseUser).not.toHaveBeenCalled();
    expect(listingUpdates).toEqual([]);
    expect(res._getJSONData().data).toEqual(
      expect.objectContaining({
        id: SIGNATURE_ID,
        display_name: "Owner O.",
        is_public: true,
        already_signed: true,
      })
    );
    expect(createNominationSignature).not.toHaveBeenCalled();
  });

  it("blocks success when the existing listing update fails", async () => {
    const { client, listingUpdates } = buildSupabaseHarness({
      listingUpdateError: { message: "database unavailable" },
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (findSignerSignature as jest.Mock).mockResolvedValue(existingSignature);
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(500);
    expect(res._getJSONData().error).toMatch(/could not update/i);
    expect(listingUpdates).toHaveLength(1);
    expect(createNominationSignature).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("refetches and synchronizes the winner after a concurrent 23505 insert", async () => {
    const { client, listingUpdates } = buildSupabaseHarness();
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(client);
    (findSignerSignature as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingSignature);
    (createNominationSignature as jest.Mock).mockRejectedValue(
      Object.assign(new Error("duplicate key"), { code: "23505" })
    );
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const { req, res } = createPost();

    await handler(req, res);

    expect(res._getStatusCode()).toBe(200);
    expect(findSignerSignature).toHaveBeenCalledTimes(2);
    expect(listingUpdates).toEqual([
      {
        id: SIGNATURE_ID,
        payload: {
          signer_id: OWNER_PROFILE_ID,
          display_name: "Anonymous",
          is_public: false,
        },
      },
    ]);
    expect(res._getJSONData().data).toEqual(
      expect.objectContaining({
        id: SIGNATURE_ID,
        display_name: "Anonymous",
        is_public: false,
        already_signed: true,
      })
    );
    consoleError.mockRestore();
  });
});
