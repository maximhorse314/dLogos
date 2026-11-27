/** @jest-environment node */
import type { SupabaseClient } from "@supabase/supabase-js";

/** The profile lookup is Drizzle: a handle that answers the one `select … where … limit(1)` with `profile`, recording the where. */
let profile: { id: string } | null = null;
let failLookup = false;
const lookups: unknown[] = [];
jest.mock("@/db/client", () => ({
  getDb: async () => ({
    select: () => ({
      from: () => ({
        where: (condition: unknown) => {
          lookups.push(condition);
          return { limit: async () => (failLookup ? Promise.reject(new Error("connection reset")) : profile ? [profile] : []) };
        },
      }),
    }),
  }),
}));

import { resolvePledgeBacker } from "../backer";

function auth(user: { id: string } | null) {
  return { auth: { getUser: jest.fn(async () => ({ data: { user }, error: user ? null : { message: "invalid" } })) } } as unknown as SupabaseClient;
}

beforeEach(() => {
  profile = { id: "profile-1" };
  failLookup = false;
  lookups.length = 0;
});

describe("resolvePledgeBacker", () => {
  it("is the profile linked to the Supabase user the token proves", async () => {
    const client = auth({ id: "auth-1" });
    expect(await resolvePledgeBacker(client, "token")).toBe("profile-1");
    expect(client.auth.getUser).toHaveBeenCalledWith("token");
    expect(lookups).toHaveLength(1);
  });

  it("is null without a token (looking nothing up), for a token Supabase rejects, and for a user with no profile", async () => {
    expect(await resolvePledgeBacker(auth({ id: "a" }), null)).toBeNull();
    expect(await resolvePledgeBacker(auth(null), "bad")).toBeNull();
    expect(lookups).toHaveLength(0);
    profile = null;
    expect(await resolvePledgeBacker(auth({ id: "a" }), "token")).toBeNull();
  });

  it("throws internal (try again), not null (sign in), when Supabase Auth cannot answer", async () => {
    for (const error of [{ status: 500, name: "AuthApiError" }, { status: 503, name: "AuthRetryableFetchError" }, { status: 0, name: "AuthRetryableFetchError" }]) {
      const client = { auth: { getUser: jest.fn(async () => ({ data: { user: null }, error })) } } as unknown as SupabaseClient;
      await expect(resolvePledgeBacker(client, "token")).rejects.toMatchObject({ code: "internal" });
    }
    const rejected = { auth: { getUser: jest.fn(async () => ({ data: { user: null }, error: { status: 403, name: "AuthApiError" } })) } } as unknown as SupabaseClient;
    expect(await resolvePledgeBacker(rejected, "token")).toBeNull();
    expect(lookups).toHaveLength(0);
  });

  it("is null, never a throw, when the profile lookup fails", async () => {
    failLookup = true;
    expect(await resolvePledgeBacker(auth({ id: "a" }), "token")).toBeNull();
  });
});
