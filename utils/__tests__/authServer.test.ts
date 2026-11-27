/** @jest-environment node */
import jwt from "jsonwebtoken";
import type { NextApiRequest } from "next";

jest.mock("@/services/backendAuthService", () => ({ getBackendSupabaseUser: jest.fn(async () => null) }));
// The lookup is `services/auth` `findAuthProfileId` (PGlite: authFlows.pglite.ts); here only the identity it is given.
const mockCall = jest.fn(async (_service: unknown, _identity: unknown) => ({ data: "profile-1" }));
jest.mock("@/lib/services/callService", () => ({ callService: (service: unknown, identity: unknown) => mockCall(service, identity) }));

import { getAllAuthUserProfileId } from "@/utils/authServer";

const SECRET = "test-secret";

function requestWith(claims: Record<string, unknown>): NextApiRequest {
  const now = Math.floor(Date.now() / 1000);
  const token = jwt.sign({ role: "anon", iat: now - 60, exp: now + 120, ...claims }, SECRET);
  return { headers: { authorization: `Bearer ${token}` } } as unknown as NextApiRequest;
}

describe("getAllAuthUserProfileId", () => {
  beforeAll(() => {
    process.env.SUPABASE_JWT_SECRET = SECRET;
  });

  it("resolves a Server Action's own call by the identity cookie's profile id, not the address", async () => {
    await expect(getAllAuthUserProfileId(requestWith({ email: "Fan@Example.com", profile_id: "profile-1" }))).resolves.toBe("profile-1");
    expect(mockCall.mock.calls.at(-1)?.[1]).toMatchObject({ profileId: "profile-1" });
  });

  it("still resolves a client's email token by its address", async () => {
    await getAllAuthUserProfileId(requestWith({ email: "fan@example.com" }));
    expect(mockCall.mock.calls.at(-1)?.[1]).toEqual({ profileId: undefined, supabaseUserId: undefined, dynamicUserId: undefined, email: "fan@example.com" });
  });

  it("answers the old not-found error when no single profile matches", async () => {
    mockCall.mockResolvedValueOnce({ data: null as unknown as string });
    await expect(getAllAuthUserProfileId(requestWith({ email: "nobody@example.com" }))).rejects.toThrow("User profile not found");
  });
});
