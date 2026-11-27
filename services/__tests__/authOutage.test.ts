/**
 * @jest-environment node
 */
import { isAuthOutage, verifySupabaseAccessToken } from "@/services/backendAuthService";

/**
 * Supabase Auth being down is "try again", never "not signed in" (2026-10-29: `/auth/v1/user`
 * answered 500 while the database stalled, and signed-in fans were told to sign in). The answers
 * below go through the installed supabase-js, so the error shapes are the SDK's own.
 */

const realFetch = global.fetch;
let answer: () => Promise<Response>;

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key";
  global.fetch = (() => answer()) as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

const json = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("verifySupabaseAccessToken", () => {
  it("throws internal when Auth answers 5xx or not at all", async () => {
    // supabase-js logs the failed fetch itself.
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    for (const fail of [
      json(500, { code: 500, msg: "Unhandled server error" }),
      json(503, { message: "unavailable" }),
      async () => {
        throw new TypeError("fetch failed");
      },
    ]) {
      answer = fail;
      await expect(verifySupabaseAccessToken("a-token")).rejects.toMatchObject({ code: "internal" });
    }
    errorSpy.mockRestore();
  });

  it("is null for a token Auth rejects (4xx), the user when it accepts", async () => {
    answer = json(401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    await expect(verifySupabaseAccessToken("a-token")).resolves.toBeNull();
    answer = json(200, { id: "user-1", email: "fan@example.com", aud: "authenticated" });
    await expect(verifySupabaseAccessToken("a-token")).resolves.toMatchObject({ id: "user-1" });
  });
});

describe("isAuthOutage", () => {
  it("is a 5xx or a retryable fetch failure, nothing else", () => {
    expect(isAuthOutage(null)).toBe(false);
    expect(isAuthOutage({ status: 400, name: "AuthSessionMissingError" })).toBe(false);
    expect(isAuthOutage({ status: 403, name: "AuthApiError" })).toBe(false);
    expect(isAuthOutage({ status: 500, name: "AuthApiError" })).toBe(true);
    expect(isAuthOutage({ status: 0, name: "AuthRetryableFetchError" })).toBe(true);
  });
});
