import {
  buildIdentityCookie,
  buildClearedIdentityCookie,
  clearedIdentityCookies,
  identityCookies,
  identitySecondsLeft,
  identityToken,
  IDENTITY_TTL_SECONDS,
  readServerIdentity,
} from "@/utils/serverIdentity";
import { AUTH_HINT_MAX_AGE } from "@/utils/authHint";

const ORIGINAL_SECRET = process.env.DLOGOS_USER_COOKIE_SECRET;

describe("serverIdentity", () => {
  beforeAll(() => {
    process.env.DLOGOS_USER_COOKIE_SECRET = "test-secret-for-jwt-signing";
  });

  afterAll(() => {
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.DLOGOS_USER_COOKIE_SECRET;
    } else {
      process.env.DLOGOS_USER_COOKIE_SECRET = ORIGINAL_SECRET;
    }
  });

  function makeReq(cookieHeader: string | undefined) {
    return { headers: { cookie: cookieHeader } } as any;
  }

  it("gives the layout hint the identity's lifetime, set and cleared in the same response", () => {
    expect(AUTH_HINT_MAX_AGE).toBe(IDENTITY_TTL_SECONDS);
    const [identity, hint] = identityCookies({ id: "p_1", email: "a@example.com", x_handle: null });
    expect(identity).toContain(`Max-Age=${IDENTITY_TTL_SECONDS}`);
    expect(hint).toMatch(new RegExp(`^dlogos_signed_in=1;.*Max-Age=${IDENTITY_TTL_SECONDS}`));
    const [clearedIdentity, clearedHint] = clearedIdentityCookies();
    expect(clearedIdentity).toContain("Max-Age=0");
    expect(clearedHint).toMatch(/^dlogos_signed_in=;.*Max-Age=0/);
  });

  it("tells how long the request's identity has left (0 when missing, forged or expired)", () => {
    const cookie = buildIdentityCookie({ id: "p_1", email: "a@example.com", x_handle: null }).split(";")[0];
    const now = Date.now();
    expect(Math.abs(identitySecondsLeft(makeReq(cookie), now) - IDENTITY_TTL_SECONDS)).toBeLessThanOrEqual(2);
    expect(identitySecondsLeft(makeReq(cookie), now + (IDENTITY_TTL_SECONDS + 5) * 1000)).toBe(0);
    expect(identitySecondsLeft(makeReq(undefined))).toBe(0);
    expect(identitySecondsLeft(makeReq("dlogos_user=not-a-token"))).toBe(0);
  });

  it("carries the verified Supabase user only when it is the profile's linked user", () => {
    const read = (token: string) => readServerIdentity(makeReq(`dlogos_user=${token}`));
    const profile = { id: "p_1", email: "a@example.com", x_handle: null, supabase_user_id: "sb_1" };
    expect(read(identityToken(profile, "sb_1"))).toEqual({ profile_id: "p_1", email: "a@example.com", x_handle: null, supabase_user_id: "sb_1" });
    // Not the profile's linked user, no verified user (the email-only sign-in), or a profile linked to none: no claim.
    expect(read(identityToken(profile, "sb_2"))).toEqual({ profile_id: "p_1", email: "a@example.com", x_handle: null });
    expect(read(identityToken(profile))).toEqual({ profile_id: "p_1", email: "a@example.com", x_handle: null });
    expect(read(identityToken({ ...profile, supabase_user_id: null }, "sb_1"))).toEqual({ profile_id: "p_1", email: "a@example.com", x_handle: null });
  });

  it("roundtrips a valid identity through cookie", () => {
    const cookie = buildIdentityCookie({
      id: "p_123",
      email: "alice@example.com",
      x_handle: "@alice",
    });
    const value = cookie.split(";")[0]; // `dlogos_user=<jwt>`
    const identity = readServerIdentity(makeReq(value));
    expect(identity).toEqual({
      profile_id: "p_123",
      email: "alice@example.com",
      x_handle: "@alice",
    });
  });

  it("rejects a tampered cookie", () => {
    const cookie = buildIdentityCookie({
      id: "p_123",
      email: "alice@example.com",
      x_handle: null,
    });
    const value = cookie.split(";")[0];
    const [name, jwt] = value.split("=");
    const tamperedJwt = jwt.slice(0, -3) + (jwt.slice(-3) === "AAA" ? "BBB" : "AAA");
    expect(readServerIdentity(makeReq(`${name}=${tamperedJwt}`))).toBeNull();
  });

  it("returns null when cookie is absent", () => {
    expect(readServerIdentity(makeReq(undefined))).toBeNull();
    expect(readServerIdentity(makeReq("other=1"))).toBeNull();
  });

  it("clears the cookie via Max-Age=0", () => {
    const cleared = buildClearedIdentityCookie();
    expect(cleared).toContain("dlogos_user=");
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("Path=/");
    expect(cleared).toContain("HttpOnly");
  });
});
