/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/route";

// ── Shared mocks ─────────────────────────────────────────────────────────────

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
  getBackendSupabaseUser: jest.fn().mockResolvedValue({ email: "admin@dlogos.xyz" }),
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
  isDLogosEmail: () => true,
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
  createNominationSignature: jest.fn(),
}));
// Off-the-response side effects are captured, so a test can await them.
const background: Promise<unknown>[] = [];
jest.mock("@/services/opsRunner", () => ({
  runInBackground: (p: Promise<unknown>) => background.push(p),
  submitSupporterEvent: jest.fn(async () => undefined),
}));
const requestShareImagesInBackground = jest.fn((..._a: unknown[]) => undefined);
const shareImageRefFromIds = jest.fn(async (..._a: unknown[]) => ({ page: "nomination", ids: { podcast: "lex-fridman", person: "elon-musk" } }));
jest.mock("@/services/shareImages", () => ({
  requestShareImagesInBackground: (...a: unknown[]) => requestShareImagesInBackground(...a),
  shareImageRefFromIds: (...a: unknown[]) => shareImageRefFromIds(...a),
}));
jest.mock("@/lib/urlAliases/readShareAlias", () => ({
  readNominationShareAlias: jest.fn(async () => "elon-on-lex-fridman"),
}));

import { readNominationShareAlias } from "@/lib/urlAliases/readShareAlias";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import {
  resolveNomineeIdentifier,
  createNominationSignature,
} from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const PODCAST_ID   = "00000000-0000-4000-8000-000000000001";
const PROFILE_ID   = "00000000-0000-4000-8000-000000000002";
const SIG_ID       = "00000000-0000-4000-8000-000000000003";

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

/** Build a chainable supabase mock that always returns success for any call. */
function buildNoopChain(): any {
  const chain: any = {};
  chain.from     = jest.fn(() => chain);
  chain.select   = jest.fn(() => chain);
  chain.eq       = jest.fn(() => chain);
  chain.is       = jest.fn(() => chain);
  chain.update   = jest.fn(() => chain);
  chain.delete   = jest.fn(() => chain);
  chain.insert   = jest.fn(() => chain);
  chain.order    = jest.fn(() => chain);
  chain.or       = jest.fn(() => chain);
  chain.limit    = jest.fn(() => chain); // the idempotency probe: .limit(1).maybeSingle()
  chain.range    = jest.fn(async () => ({ data: [], error: null, count: 0 }));
  chain.single   = jest.fn(async () => ({ data: null, error: null }));
  chain.maybeSingle = jest.fn(async () => ({ data: null, error: null }));
  return chain;
}

/**
 * `nomination_signatures` for a signer with no row yet. The idempotency probe
 * (findSignerSignature: select.eq.eq.(eq|or).limit(1).maybeSingle) finds none.
 */
function signaturesNoExisting(): any {
  const q: any = {};
  for (const m of ["select", "eq", "or", "limit"]) q[m] = jest.fn(() => q);
  q.single = jest.fn(async () => ({ data: null, error: null }));
  q.maybeSingle = jest.fn(async () => ({ data: null, error: null }));
  q.update = jest.fn(() => ({ eq: jest.fn(() => ({ is: jest.fn(async () => ({ error: null })) })) }));
  return q;
}

beforeEach(() => {
  jest.clearAllMocks();
  background.length = 0;
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue(fakeProfile);
});

// ── POST: routes through createNominationSignature ────────────────────────────

describe("POST /signatures — create via nomineeProfileService", () => {
  it("routes through createNominationSignature with profileId (C2: handle + slug params both work)", async () => {
    // User client: signer profile lookup returns null (no linked account),
    // existing-sig check (nominee_profile_id) also returns null.
    const userChain = buildNoopChain();
    userChain.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn(async () => ({ data: null, error: null })),
            })),
          })),
        };
      }
      // nomination_signatures — existing check returns null (nominee_profile_id path)
      return signaturesNoExisting();
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(userChain);

    // Service role client: used for metadata update after signature creation
    const serviceChain = buildNoopChain();
    serviceChain.update = jest.fn(() => ({
      eq: jest.fn(async () => ({ error: null })),
    }));
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(serviceChain);

    const sigResult = { id: "00000000-0000-4000-8000-000000000099", invite_code: "INVITE1", signature_number: 5, is_new: true };
    (createNominationSignature as jest.Mock).mockResolvedValueOnce(sigResult);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id: PODCAST_ID, xHandle: "elonmusk" },
      body: {
        first_name: "Alice",
        last_name: "Smith",
        email: "alice@example.com",
        is_public: true,
      },
    });

    await handler(req, res);

    // C2: POST resolves via profileId (not xHandle) so slug params also work.
    // resolveNomineeIdentifier was called with the raw param ("elonmusk"); the
    // fakeProfile mock returns PROFILE_ID which is passed to createNominationSignature.
    expect(resolveNomineeIdentifier).toHaveBeenCalledWith("elonmusk");
    expect(createNominationSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        podcastId: PODCAST_ID,
        nominee: { profileId: PROFILE_ID },
        signer: expect.objectContaining({
          firstName: "Alice",
          lastName: "Smith",
          email: "alice@example.com",
          isPublic: true,
        }),
      })
    );

    expect(res._getStatusCode()).toBe(201);
    const body = res._getJSONData();
    expect(body.success).toBe(true);
    expect(body.data.signature.id).toBe("00000000-0000-4000-8000-000000000099");
    expect(body.data.signature.invite_code).toBe("INVITE1");
    expect(body.data.signature.signature_number).toBe(5);
    expect(body.data.signature.is_new).toBe(true);
    // The trigger minted the pair's link inside the insert, so the answer carries it.
    expect(readNominationShareAlias).toHaveBeenCalledWith(serviceChain, PODCAST_ID, PROFILE_ID);
    expect(body.data.share_alias).toBe("elon-on-lex-fridman");
  });

  it("a new vote asks for the pair's vote images on the server, by the pair's slugs", async () => {
    const userChain = buildNoopChain();
    // No signer profile, no existing signature.
    userChain.from.mockImplementation(() => signaturesNoExisting());
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(userChain);
    const serviceChain = buildNoopChain();
    serviceChain.maybeSingle = jest.fn(async () => ({ data: { slug: "lex-fridman", name: "Lex Fridman" }, error: null }));
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(serviceChain);
    (createNominationSignature as jest.Mock).mockResolvedValueOnce({ id: SIG_ID, invite_code: "I", signature_number: 6, is_new: true });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id: PODCAST_ID, xHandle: "elonmusk" },
      body: { first_name: "Alice", email: "alice@example.com", is_public: true },
    });
    await handler(req, res);
    expect(res._getStatusCode()).toBe(201);
    await Promise.allSettled(background);

    expect(requestShareImagesInBackground).toHaveBeenCalledTimes(1);
    expect(shareImageRefFromIds).toHaveBeenCalledWith(expect.objectContaining({ kind: "nomination", podcastId: PODCAST_ID }));
    expect(requestShareImagesInBackground).toHaveBeenCalledWith([
      { ref: { page: "nomination", ids: { podcast: "lex-fridman", person: "elon-musk" } }, image: "nomination.default" },
      { ref: { page: "podcast", ids: { podcast: "lex-fridman" } }, image: "podcast.default" },
      { ref: { page: "speaker", ids: { person: "elon-musk" } }, image: "speaker.default" },
    ]);
  });

  it("C2: POST with slug param resolves to profile and passes profileId to createNominationSignature", async () => {
    const slugParam = "elon-musk-abc123";
    const slugProfile = {
      id: PROFILE_ID,
      slug: slugParam,
      x_handle: "@elonmusk",
      first_name: "Elon",
      last_name: "Musk",
      image_url: null,
      profile_type: "reserved",
      node_type: "kol",
      x_follower_count: null,
    };
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(slugProfile);

    const userChain = buildNoopChain();
    userChain.from.mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              single: jest.fn(async () => ({ data: null, error: null })),
            })),
          })),
        };
      }
      return signaturesNoExisting();
    });
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(userChain);
    const serviceChain = buildNoopChain();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(serviceChain);

    const sigResult = { id: "sig-slug-test", invite_code: "SLUG1", signature_number: 1, is_new: true };
    (createNominationSignature as jest.Mock).mockResolvedValueOnce(sigResult);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id: PODCAST_ID, xHandle: slugParam },
      body: { first_name: "Dana", last_name: "White", email: "dana@example.com", is_public: true },
    });

    await handler(req, res);

    // Resolver must receive the raw slug param (no '@' prepended)
    expect(resolveNomineeIdentifier).toHaveBeenCalledWith(slugParam);
    // createNominationSignature must use profileId (not xHandle) so X-less nominees work
    expect(createNominationSignature).toHaveBeenCalledWith(
      expect.objectContaining({ nominee: { profileId: PROFILE_ID } })
    );
    expect(res._getStatusCode()).toBe(201);
  });
});

// ── POST: error-code mapping ──────────────────────────────────────────────────

describe("POST /signatures — error code mapping", () => {
  /** Build a user-scoped chain where the idempotency probe returns no existing sig. */
  function buildUserChainNoExisting(): any {
    return {
      from: jest.fn((table: string) => {
        if (table === "profiles") {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                single: jest.fn(async () => ({ data: null, error: null })),
              })),
            })),
          };
        }
        // nomination_signatures — existing check returns null
        return signaturesNoExisting();
      }),
    };
  }

  // Every case here drives a failed create, which the route logs before mapping it.
  let logged: jest.SpyInstance;
  beforeEach(() => {
    logged = jest.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => logged.mockRestore());

  it("returns 409 when createNominationSignature throws an error with code '23505'", async () => {
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(buildUserChainNoExisting());
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(buildNoopChain());

    const dupError = Object.assign(new Error("create_nomination_signature: duplicate key value"), { code: "23505" });
    (createNominationSignature as jest.Mock).mockRejectedValueOnce(dupError);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id: PODCAST_ID, xHandle: "elonmusk" },
      body: {
        first_name: "Bob",
        last_name: "Jones",
        email: "bob@example.com",
        is_public: true,
      },
    });

    await handler(req, res);

    expect(logged).toHaveBeenCalledWith("Error creating signature:", dupError);
    expect(res._getStatusCode()).toBe(409);
    const body = res._getJSONData();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/already signed/i);
  });

  it("returns 404 when createNominationSignature throws an error with code '23503'", async () => {
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(buildUserChainNoExisting());
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(buildNoopChain());

    const fkError = Object.assign(new Error("create_nomination_signature: foreign key violation"), { code: "23503" });
    (createNominationSignature as jest.Mock).mockRejectedValueOnce(fkError);

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "POST",
      query: { id: PODCAST_ID, xHandle: "elonmusk" },
      body: {
        first_name: "Carol",
        last_name: "White",
        email: "carol@example.com",
        is_public: true,
      },
    });

    await handler(req, res);

    expect(logged).toHaveBeenCalledWith("Error creating signature:", fkError);
    expect(res._getStatusCode()).toBe(404);
    const body = res._getJSONData();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/podcast not found/i);
  });
});

// ── DELETE: resolves profile, 404s on unknown handle ─────────────────────────

describe("DELETE /signatures — admin delete via profile resolution", () => {
  it("404s when resolveNomineeIdentifier returns null for unknown handle", async () => {
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(null);

    const serviceChain = buildNoopChain();
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue(serviceChain);
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(buildNoopChain());

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: PODCAST_ID, xHandle: "ghosthandle", signatureId: SIG_ID },
    });

    await handler(req, res);

    expect(res._getStatusCode()).toBe(404);
    const body = res._getJSONData();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/nominee not found/i);
  });

  it("deletes signature scoped by nominee_profile_id (not x_handle)", async () => {
    (resolveNomineeIdentifier as jest.Mock).mockResolvedValueOnce(fakeProfile);
    (createBackendSupabaseClient as jest.Mock).mockReturnValue(buildNoopChain());

    const sigRow = { id: SIG_ID, podcast_id: PODCAST_ID, nominee_profile_id: PROFILE_ID };

    // Track eq calls for assertions
    const eqCalls: string[] = [];
    const adminSigChain: any = {
      select: jest.fn(() => adminSigChain),
      eq: jest.fn((field: string) => {
        eqCalls.push(field);
        return adminSigChain;
      }),
      delete: jest.fn(() => adminSigChain),
      single: jest.fn(async () => ({ data: sigRow, error: null })),
    };

    let nomSigCallCount = 0;
    (createBackendServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === "nomination_videos") {
          return {
            delete: jest.fn(() => ({
              eq: jest.fn(() => ({ eq: jest.fn(async () => ({ error: null })) })),
            })),
          };
        }
        if (table === "nomination_signatures") {
          nomSigCallCount++;
          if (nomSigCallCount === 1) return adminSigChain; // fetch/verify step
          return {
            delete: jest.fn(() => ({
              eq: jest.fn(async () => ({ error: null })),
            })),
          };
        }
        return buildNoopChain();
      }),
    });

    const { req, res } = createMocks<NextApiRequest, NextApiResponse>({
      method: "DELETE",
      query: { id: PODCAST_ID, xHandle: "elonmusk", signatureId: SIG_ID },
    });

    await handler(req, res);

    // Verify the profile FK was used in the lookup (not x_handle)
    expect(eqCalls).toContain("nominee_profile_id");
    expect(eqCalls).not.toContain("x_handle");

    expect(res._getStatusCode()).toBe(200);
    const body = res._getJSONData();
    expect(body.data.deleted).toBe(true);
  });
});
