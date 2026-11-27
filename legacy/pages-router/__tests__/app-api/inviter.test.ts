/** @jest-environment node */
import { createMocks } from "node-mocks-http";
import type { NextApiRequest, NextApiResponse } from "next";
import * as handlerRoute from "@/app/api/v2/podcasts/[id]/nominations/[xHandle]/inviter/route";

jest.mock("@/services/backendAuthService", () => ({
  createBackendSupabaseClient: jest.fn(),
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  resolveNomineeIdentifier: jest.fn(),
}));
jest.mock("@/utils/apiSecurity", () => ({
  withPublicReadApi: jest.fn(() => Promise.resolve({ success: true })),
}));

import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { routeAsPagesHandler } from "@/__tests__/helpers/apiRoute";

const handler = routeAsPagesHandler(handlerRoute);

const PODCAST_ID = "00000000-0000-0000-0000-000000000001";

/** A chain that records its .eq() filters and resolves maybeSingle() with `result`. */
function mockSignatures(result: { data: unknown; error: unknown }) {
  const eqs: [string, unknown][] = [];
  const chain: any = {
    select: jest.fn(() => chain),
    eq: jest.fn((col: string, val: unknown) => {
      eqs.push([col, val]);
      return chain;
    }),
    limit: jest.fn(() => chain),
    maybeSingle: jest.fn(() => Promise.resolve(result)),
  };
  (createBackendSupabaseClient as jest.Mock).mockReturnValue({ from: jest.fn(() => chain) });
  return eqs;
}

async function call(query: Record<string, string>) {
  const { req, res } = createMocks<NextApiRequest, NextApiResponse>({ method: "GET", query });
  await handler(req, res);
  return { status: res._getStatusCode(), body: JSON.parse(res._getData()) };
}

beforeEach(() => {
  jest.clearAllMocks();
  (resolveNomineeIdentifier as jest.Mock).mockResolvedValue({ id: "nominee-1" });
});

describe("GET inviter", () => {
  it("returns a public inviter's first name and photo", async () => {
    const eqs = mockSignatures({
      data: { first_name: "Maya Chen", display_name: null, is_public: true, signer: { image_url: "maya.jpg" } },
      error: null,
    });
    const { status, body } = await call({ id: PODCAST_ID, xHandle: "ada-lovelace", code: "AB12CD" });
    expect(status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.inviter).toEqual({ name: "Maya", avatarUrl: "maya.jpg" });
    // Scoped to this nomination and filtered to public signers, not just trusted to RLS.
    expect(eqs).toEqual(
      expect.arrayContaining([
        ["podcast_id", PODCAST_ID],
        ["nominee_profile_id", "nominee-1"],
        ["invite_code", "AB12CD"],
        ["is_public", true],
      ]),
    );
  });

  it("never names a private signer", async () => {
    mockSignatures({ data: { first_name: "Secret", display_name: null, is_public: false, signer: null }, error: null });
    const { body } = await call({ id: PODCAST_ID, xHandle: "ada-lovelace", code: "AB12CD" });
    expect(body.data.inviter).toBeNull();
  });

  it("returns null for an unknown code", async () => {
    mockSignatures({ data: null, error: null });
    const { status, body } = await call({ id: PODCAST_ID, xHandle: "ada-lovelace", code: "NOPE" });
    expect(status).toBe(200);
    expect(body.data.inviter).toBeNull();
  });

  it("rejects a malformed code without querying", async () => {
    const eqs = mockSignatures({ data: null, error: null });
    const { status, body } = await call({ id: PODCAST_ID, xHandle: "ada-lovelace", code: "<script>" });
    expect(status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.message).toBeTruthy();
    expect(eqs).toHaveLength(0);
  });

  it("does not leak the driver error", async () => {
    mockSignatures({ data: null, error: { message: "relation secret_table does not exist" } });
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const { status, body } = await call({ id: PODCAST_ID, xHandle: "ada-lovelace", code: "AB12CD" });
    expect(status).toBe(500);
    expect(body.error).toBe("inviter_lookup_failed");
    expect(JSON.stringify(body)).not.toContain("secret_table");
    spy.mockRestore();
  });
});
