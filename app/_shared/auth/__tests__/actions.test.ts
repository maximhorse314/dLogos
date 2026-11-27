/** @jest-environment node */
let requestHeaders = new Headers();
const jarSet = jest.fn();
jest.mock("next/headers", () => ({ headers: async () => requestHeaders, cookies: async () => ({ set: (...a: unknown[]) => jarSet(...a) }) }));
const afterQueue: (() => unknown)[] = [];
jest.mock("next/server", () => ({ after: (task: () => unknown) => afterQueue.push(task) }));
let identity: { profile_id: string; email: string; x_handle: null } | null = null;
jest.mock("@/utils/serverIdentity", () => ({
  readServerIdentity: () => identity,
  identityToken: (p: { id: string }, verified?: string) => (verified ? `token-for-${p.id}:sb=${verified}` : `token-for-${p.id}`),
  IDENTITY_COOKIE_NAME: "dlogos_user",
  IDENTITY_TTL_SECONDS: 3600,
}));
jest.mock("@/db/client", () => ({ getDb: async () => "db" }));
// A fresh rate-limit store per test: the per-address budgets would otherwise carry across tests.
const mockStores: { current?: RateLimitStore } = {};
jest.mock("@/lib/rateLimit/store", () => ({
  ...jest.requireActual("@/lib/rateLimit/store"),
  rateLimitStore: { hit: (key: string, max: number, windowMs: number) => mockStores.current!.hit(key, max, windowMs) },
}));
const svc = {
  signInEmailOnly: jest.fn(),
  signInEmailCode: jest.fn(),
  signInX: jest.fn(),
  claimX: jest.fn(),
  linkX: jest.fn(),
  sendEmailSignInCode: jest.fn(),
  sendEmailChangeLink: jest.fn(),
  sendWelcomeEmail: jest.fn(),
};
jest.mock("@/services/auth", () => ({
  sendEmailSignInCode: (...a: unknown[]) => svc.sendEmailSignInCode(...a),
  sendEmailChangeLink: (...a: unknown[]) => svc.sendEmailChangeLink(...a),
  sendWelcomeEmail: (...a: unknown[]) => svc.sendWelcomeEmail(...a),
  signInEmailOnly: (...a: unknown[]) => svc.signInEmailOnly(...a),
  signInEmailCode: (...a: unknown[]) => svc.signInEmailCode(...a),
  signInX: (...a: unknown[]) => svc.signInX(...a),
  claimX: (...a: unknown[]) => svc.claimX(...a),
  linkX: (...a: unknown[]) => svc.linkX(...a),
}));
const submitted = jest.fn();
jest.mock("@/services/opsRunner", () => ({ submitEffect: async (...a: unknown[]) => submitted(...a) }));
const captured = jest.fn();
jest.mock("@/lib/analytics/server", () => ({ captureServerEvent: async (event: string, props: unknown) => captured(event, props) }));
const unconfirmed = jest.fn(async (_db: unknown, _input: { xHandle: string }) => ({ profileId: "p-1", email: "ada@example.com", voteCount: 3 }));
jest.mock("@/services/votes", () => ({ countVotesByHandle: (db: unknown, input: { xHandle: string }) => unconfirmed(db, input) }));

import { AppError } from "@/lib/errors";
import { createMemoryStore, type RateLimitStore } from "@/lib/rateLimit/store";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { claimWithX, linkXAccount, requestEmailChange, requestEmailSignInCode, signInWithEmailCode, signInWithEmailOnly, signInWithX, signOut } from "../actions";

const PROFILE = { id: "p-1", slug: "ada-1", email: "ada@example.com", x_handle: null, created_at: new Date().toISOString() };
const flush = () => Promise.all(afterQueue.splice(0).map((task) => task()));
const cookieNames = () => jarSet.mock.calls.map((c) => [c[0], c[1]]);

let ipSeq = 0;
beforeEach(() => {
  jest.clearAllMocks();
  mockStores.current = createMemoryStore();
  afterQueue.length = 0;
  identity = null;
  requestHeaders = new Headers({ "x-forwarded-for": `61.0.0.${++ipSeq}`, host: "podcastshaper.com", "x-forwarded-proto": "https" });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("signInWithEmailOnly", () => {
  it("a new address: signed in, the identity cookie and hint set, the sign-up captured", async () => {
    svc.signInEmailOnly.mockResolvedValueOnce({ profile: PROFILE });
    expect(await signInWithEmailOnly({ email: "ada@example.com", first_name: "Ada" })).toEqual({ success: true, data: { profile: PROFILE }, message: "Signed in.", error: null });
    expect(svc.signInEmailOnly).toHaveBeenCalledWith("db", expect.objectContaining({ email: "ada@example.com", firstName: "Ada", origin: "https://podcastshaper.com" }));
    expect(cookieNames()).toEqual([["dlogos_user", "token-for-p-1"], ["dlogos_signed_in", "1"]]);
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signupSuccess, { method: "email_only", has_x_handle: false, user_id: "p-1" });
    expect(captured).not.toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signinSuccess, expect.anything());
  });

  it("an address with an account: the code was sent, nobody signed in", async () => {
    svc.signInEmailOnly.mockResolvedValueOnce({ codeSentTo: "ada@example.com" });
    expect(await signInWithEmailOnly({ email: "ada@example.com" })).toMatchObject({ success: true, data: { code_sent: true, email: "ada@example.com" } });
    expect(jarSet).not.toHaveBeenCalled();
  });

  it("a bad address never reaches the service; a code that could not be sent says so", async () => {
    expect(await signInWithEmailOnly({ email: "nope" })).toMatchObject({ success: false, error: "invalid_input", message: "Enter a valid email address." });
    expect(svc.signInEmailOnly).not.toHaveBeenCalled();
    svc.signInEmailOnly.mockRejectedValueOnce(new AppError("unavailable", { details: { reason: "Email address is invalid" } }));
    expect(await signInWithEmailOnly({ email: "ada@example.com" })).toMatchObject({ success: false, error: "unavailable", message: "Couldn't send the code. Please try again." });
  });

  it("one email a minute per address (the admin API has no per-address limit of its own)", async () => {
    svc.signInEmailOnly.mockResolvedValue({ codeSentTo: "ada@example.com" });
    expect(await signInWithEmailOnly({ email: "ada@example.com" })).toMatchObject({ success: true });
    expect(await signInWithEmailOnly({ email: "ADA@example.com" })).toMatchObject({ success: false, error: "rate_limited", message: expect.stringContaining("once every 60 seconds") });
    expect(svc.signInEmailOnly).toHaveBeenCalledTimes(1);
  });
});

describe("requestEmailSignInCode", () => {
  it("Supabase mints the code and services/auth sends it, branded by the request's host, with the typed names", async () => {
    svc.sendEmailSignInCode.mockResolvedValueOnce({ code_sent: true, email: "ada@example.com" });
    expect(await requestEmailSignInCode({ email: " ada@example.com ", first_name: "Ada" })).toEqual({ success: true, data: { code_sent: true, email: "ada@example.com" }, message: "We sent you a code.", error: null });
    expect(svc.sendEmailSignInCode).toHaveBeenCalledWith("db", {
      email: "ada@example.com",
      redirectTo: "https://podcastshaper.com/auth/callback",
      metadata: { brand_origin: "podcastshaper.com", first_name: "Ada", last_name: undefined },
    });
    expect(jarSet).not.toHaveBeenCalled();
  });

  it("refuses a bad address or a field it does not know, before sending", async () => {
    expect(await requestEmailSignInCode({ email: "nope" })).toMatchObject({ success: false, error: "invalid_input", message: "Enter a valid email address." });
    expect(await requestEmailSignInCode({ email: "ada@example.com", redirect_to: "https://evil.example" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.sendEmailSignInCode).not.toHaveBeenCalled();
  });

  it("rate-limits by address (one a minute, Supabase's wording) and by IP (30 per 5 minutes)", async () => {
    svc.sendEmailSignInCode.mockResolvedValue({ code_sent: true, email: "x" });
    expect(await requestEmailSignInCode({ email: "ada@example.com" })).toMatchObject({ success: true });
    expect(await requestEmailSignInCode({ email: "ada@example.com" })).toMatchObject({
      success: false,
      error: "rate_limited",
      message: "For security purposes, you can only request a new email once every 60 seconds. Please wait a moment and try again.",
    });
    // The refused request counted against the IP too: 28 more fill its 30.
    for (let i = 0; i < 28; i++) expect(await requestEmailSignInCode({ email: `fan${i}@example.com` })).toMatchObject({ success: true });
    expect(await requestEmailSignInCode({ email: "one-more@example.com" })).toMatchObject({ success: false, error: "rate_limited", message: expect.stringContaining("from your network") });
    expect(svc.sendEmailSignInCode).toHaveBeenCalledTimes(29);
  });

  it("a failed send says the code was not sent", async () => {
    svc.sendEmailSignInCode.mockRejectedValueOnce(new Error("[auth email] Resend refused the email: validation_error"));
    expect(await requestEmailSignInCode({ email: "ada@example.com" })).toMatchObject({ success: false, error: "internal", message: "Couldn't send the code. Please try again." });
  });
});

describe("requestEmailChange", () => {
  it("is for a signed-in viewer; the new address gets the link", async () => {
    expect(await requestEmailChange("t", { email: "new@example.com" })).toMatchObject({ success: false, error: "sign_in" });
    identity = { profile_id: "p-1", email: "ada@example.com", x_handle: null };
    svc.sendEmailChangeLink.mockResolvedValueOnce({ email: "new@example.com" });
    expect(await requestEmailChange("t", { email: "new@example.com" })).toMatchObject({ success: true, data: { email: "new@example.com" }, message: expect.stringContaining("We've sent a verification email to new@example.com") });
    expect(svc.sendEmailChangeLink).toHaveBeenCalledWith("db", { accessToken: "t", newEmail: "new@example.com", origin: "https://podcastshaper.com" });
  });

  it("words the refusals and limits the new address to one email a minute", async () => {
    identity = { profile_id: "p-1", email: "ada@example.com", x_handle: null };
    svc.sendEmailChangeLink.mockRejectedValueOnce(new AppError("conflict", { details: { reason: "email_exists" } }));
    expect(await requestEmailChange("t", { email: "taken@example.com" })).toMatchObject({ success: false, error: "conflict", message: "That email address is already used by another account." });
    svc.sendEmailChangeLink.mockRejectedValueOnce(new AppError("invalid_input", { details: { reason: "same_email" } }));
    expect(await requestEmailChange("t", { email: "ada@example.com" })).toMatchObject({ success: false, message: "Please enter a different email address." });
    svc.sendEmailChangeLink.mockResolvedValue({ email: "new@example.com" });
    expect(await requestEmailChange("t", { email: "new@example.com" })).toMatchObject({ success: true });
    expect(await requestEmailChange("t", { email: "new@example.com" })).toMatchObject({ success: false, error: "rate_limited" });
  });
});

describe("signInWithEmailCode", () => {
  it("the cookie carries the Supabase user the flow verified (the email-only cookie never does)", async () => {
    svc.signInEmailCode.mockResolvedValueOnce({ profile: PROFILE, newAccount: false, verifiedUserId: "sb-user-1" });
    expect(await signInWithEmailCode("supabase-token", {})).toMatchObject({ success: true });
    expect(cookieNames()).toEqual([["dlogos_user", "token-for-p-1:sb=sb-user-1"], ["dlogos_signed_in", "1"]]);
    jarSet.mockClear();
    svc.signInX.mockResolvedValueOnce({ profile: PROFILE, newAccount: false, verifiedUserId: "sb-user-2" });
    expect(await signInWithX("supabase-token", { email: "ada@example.com" })).toMatchObject({ success: true });
    expect(cookieNames()).toEqual([["dlogos_user", "token-for-p-1:sb=sb-user-2"], ["dlogos_signed_in", "1"]]);
  });

  it("a returning account is a sign-in, never a sign-up; Google is captured as Google", async () => {
    svc.signInEmailCode.mockResolvedValueOnce({ profile: PROFILE, newAccount: false });
    expect(await signInWithEmailCode("supabase-token", { provider: "google", first_name: "Ada" })).toMatchObject({ success: true, message: "Signed in." });
    expect(svc.signInEmailCode).toHaveBeenCalledWith("db", expect.objectContaining({ accessToken: "supabase-token", firstName: "Ada" }));
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signinSuccess, { method: "google", has_x_handle: false, user_id: "p-1" });
    expect(captured).not.toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signupSuccess, expect.anything());
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.googleSigninSuccess, { is_new: false });
  });

  it("the first link of a profile to its Supabase user sends the welcome once, off the response path", async () => {
    svc.signInEmailCode.mockResolvedValueOnce({ profile: { ...PROFILE, first_name: "Ada" }, newAccount: true, firstLink: true, verifiedUserId: "sb-1" });
    expect(await signInWithEmailCode("supabase-token", {})).toMatchObject({ success: true });
    expect(svc.sendWelcomeEmail).not.toHaveBeenCalled();
    await flush();
    expect(svc.sendWelcomeEmail).toHaveBeenCalledWith("db", { email: "ada@example.com", firstName: "Ada" });

    svc.sendWelcomeEmail.mockClear();
    svc.signInX.mockResolvedValueOnce({ profile: { ...PROFILE, email: null }, newAccount: true, firstLink: true, verifiedUserId: "sb-2" });
    svc.signInEmailCode.mockResolvedValueOnce({ profile: PROFILE, newAccount: false, firstLink: false, verifiedUserId: "sb-1" });
    await signInWithX("t", { email: "ada@example.com" });
    await signInWithEmailCode("supabase-token", {});
    await flush();
    expect(svc.sendWelcomeEmail).not.toHaveBeenCalled();
  });

  it("a failed welcome never fails the sign-in", async () => {
    svc.sendWelcomeEmail.mockRejectedValueOnce(new Error("[auth email] Resend refused the email: rate_limit_exceeded"));
    svc.claimX.mockResolvedValueOnce({ profile: PROFILE, newAccount: false, firstLink: true, verifiedUserId: "sb-1" });
    expect(await claimWithX("t", { profile_id: "00000000-0000-4000-8000-000000000001" })).toMatchObject({ success: true });
    await expect(flush()).resolves.toBeDefined();
    expect(svc.sendWelcomeEmail).toHaveBeenCalledTimes(1);
  });

  it("a new account from the code is a sign-up, never a sign-in", async () => {
    svc.signInEmailCode.mockResolvedValueOnce({ profile: PROFILE, newAccount: true });
    await signInWithEmailCode("supabase-token", {});
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signupSuccess, { method: "email_code", has_x_handle: false, user_id: "p-1" });
    expect(captured).not.toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signinSuccess, expect.anything());
  });

  it("a token Supabase rejects asks to sign in again; no cookie", async () => {
    svc.signInEmailCode.mockRejectedValueOnce(new AppError("sign_in", { details: { reason: "token_rejected" } }));
    expect(await signInWithEmailCode("bad", {})).toMatchObject({ success: false, error: "sign_in", message: "Please sign in again to continue." });
    expect(jarSet).not.toHaveBeenCalled();
  });
});

describe("signInWithX and claimWithX", () => {
  it("answers had_x_handle and captures the votes a handle-holder had before joining", async () => {
    svc.signInX.mockResolvedValueOnce({ profile: { ...PROFILE, x_handle: "@ada" }, unconfirmedHandle: "@ada", hadXHandle: false, newAccount: true });
    expect(await signInWithX("t", { email: "ada@example.com" })).toMatchObject({ success: true, data: { had_x_handle: false } });
    await flush();
    expect(unconfirmed).toHaveBeenCalledWith("db", { xHandle: "@ada" });
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.podcasts.voteConfirm, { user_id: "p-1", x_handle: "@ada", vote_count: 3, source: "capture_unconfirmed_votes" });
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signupSuccess, { method: "x", has_x_handle: true, user_id: "p-1" });
  });

  it("sends profile.xHandleSet when the profile takes the handle or is new, never for a handle it already had", async () => {
    svc.signInX.mockResolvedValueOnce({ profile: { ...PROFILE, x_handle: "@ada" }, hadXHandle: false, newAccount: false });
    await signInWithX("t", { email: "ada@example.com" });
    svc.claimX.mockResolvedValueOnce({ profile: { ...PROFILE, id: "p-2", x_handle: "@ada" }, hadXHandle: true, newAccount: true });
    await claimWithX("t", { profile_id: "00000000-0000-4000-8000-000000000001" });
    svc.signInX.mockResolvedValueOnce({ profile: { ...PROFILE, id: "p-3", x_handle: "@ada" }, hadXHandle: true, newAccount: false });
    await signInWithX("t", { email: "ada@example.com" });
    await flush();
    expect(submitted.mock.calls).toEqual([
      ["profile.xHandleSet", { profileId: "p-1" }],
      ["profile.xHandleSet", { profileId: "p-2" }],
    ]);
  });

  it("an X claim on an existing account is a sign-in", async () => {
    svc.claimX.mockResolvedValueOnce({ profile: { ...PROFILE, x_handle: "@ada" }, hadXHandle: false, newAccount: false });
    await claimWithX("t", { profile_id: "00000000-0000-4000-8000-000000000001" });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signinSuccess, { method: "x_claim", has_x_handle: true, user_id: "p-1" });
    expect(captured).not.toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.signupSuccess, expect.anything());
  });

  it("words the refusals", async () => {
    svc.signInX.mockRejectedValueOnce(new AppError("forbidden", { details: { reason: "email_mismatch" } }));
    expect(await signInWithX("t", { email: "x@example.com" })).toMatchObject({ success: false, message: "You can only sign in with your authenticated email address." });
    svc.claimX.mockRejectedValueOnce(new AppError("other_x_linked", { details: { linked: "@first" } }));
    expect(await claimWithX("t", { profile_id: "00000000-0000-4000-8000-000000000001" })).toMatchObject({ success: false, error: "other_x_linked", message: expect.stringContaining("(@first)") });
    svc.claimX.mockRejectedValueOnce(new AppError("x_already_linked", { details: { xHandle: "@ada" } }));
    expect(await claimWithX("t", { profile_id: "00000000-0000-4000-8000-000000000001" })).toMatchObject({ success: false, message: "This X account is already linked to a different email address." });
  });

  it("the claim needs a profile id", async () => {
    expect(await claimWithX("t", {})).toMatchObject({ success: false, error: "invalid_input" });
    expect(svc.claimX).not.toHaveBeenCalled();
  });
});

describe("linkXAccount", () => {
  it("is for the cookie's profile only", async () => {
    expect(await linkXAccount("t", {})).toMatchObject({ success: false, error: "sign_in" });
    identity = { profile_id: "p-1", email: "ada@example.com", x_handle: null };
    svc.linkX.mockResolvedValueOnce({ profile: { ...PROFILE, x_handle: "@ada" } });
    expect(await linkXAccount("t", { image_url: "a.png", profile_id: "someone-else" })).toMatchObject({ success: false, error: "invalid_input" });
    expect(await linkXAccount("t", { image_url: "a.png" })).toMatchObject({ success: true, message: "X account linked." });
    expect(svc.linkX).toHaveBeenCalledWith("db", { accessToken: "t", profileId: "p-1", imageUrl: "a.png" });
    await flush();
    expect(captured).toHaveBeenCalledWith(ANALYTICS_EVENTS.auth.xLinkSuccess, { merged: false });
    expect(submitted).toHaveBeenCalledWith("profile.xHandleSet", { profileId: "p-1" });
  });
});

it("signOut clears the identity cookie and its hint", async () => {
  expect(await signOut()).toEqual({ success: true, data: { signed_out: true }, message: "Signed out.", error: null });
  expect(jarSet.mock.calls.map((c) => [c[0], c[1], c[2].maxAge])).toEqual([["dlogos_user", "", 0], ["dlogos_signed_in", "", 0]]);
});
