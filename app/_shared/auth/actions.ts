"use server";

import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { isAppError } from "@/lib/errors";
import { guard, limit, ok, toEnvelope } from "@/lib/guard";
import { callService, type Reply } from "@/lib/services/callService";
import {
  claimX,
  linkX,
  sendEmailChangeLink,
  sendEmailSignInCode,
  sendWelcomeEmail,
  signInEmailCode,
  signInEmailOnly,
  signInX,
  type SignedInProfile,
  type SignInOutcome,
} from "@/services/auth";
import { submitEffect } from "@/services/opsRunner";
import { AUTH_HINT_COOKIE, AUTH_HINT_MAX_AGE } from "@/utils/authHint";
import { IDENTITY_COOKIE_NAME, IDENTITY_TTL_SECONDS, identityToken } from "@/utils/serverIdentity";
import { confirmEarlierVotes } from "./confirmEarlierVotes";

/**
 * THE SIGN-IN ACTIONS, one per flow (docs/features/auth/playbook.md). Supabase Auth runs in the
 * browser exactly as before (the email code, X, Google); each action takes the Supabase access token
 * the browser holds afterwards, the service verifies it and finds, makes or merges the profile, and
 * the action sets the identity cookie (`dlogos_user`, with its layout hint) on the answer. The
 * sign-in is captured on the server. Names are a convenience the browser sends; identity (the
 * address, the X handle, the Supabase user) always comes from Supabase. The auth emails (the code,
 * the email change, the welcome) are sent by `services/auth` from our server; Supabase still mints
 * and verifies the codes.
 */

const secure = process.env.NODE_ENV === "production";

/**
 * The identity cookie and its readable hint, for a profile with an address. `verifiedUserId`: the Supabase
 * user the flow verified in this request (the deep sign-ins), which the cookie carries when it is the
 * profile's linked user, so a server render may read the fan's own pledges (`utils/serverIdentity.ts`).
 */
async function setIdentity(profile: SignedInProfile, verifiedUserId?: string): Promise<void> {
  if (!profile.email) return;
  const jar = await cookies();
  jar.set(IDENTITY_COOKIE_NAME, identityToken(profile, verifiedUserId), { path: "/", httpOnly: true, sameSite: "lax", maxAge: IDENTITY_TTL_SECONDS, secure });
  jar.set(AUTH_HINT_COOKIE, "1", { path: "/", sameSite: "lax", maxAge: AUTH_HINT_MAX_AGE, secure });
}

/** The request's own origin, for the code email's link and branding. */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

type Method = "email_only" | "email_code" | "google" | "x" | "x_claim";

/**
 * The capture every sign-in ends with: `signup_success` only when it made the account (the signup
 * metric), `signin_success` for an account that existed; plus the unconfirmed-votes event when a
 * handle-holder joins.
 */
function captureSignIn(method: Method, profile: SignedInProfile, isNew: boolean, unconfirmedHandle?: string) {
  const event = isNew ? ANALYTICS_EVENTS.auth.signupSuccess : ANALYTICS_EVENTS.auth.signinSuccess;
  after(() => captureServerEvent(event, { method, has_x_handle: Boolean(profile.x_handle), user_id: profile.id }));
  if (method === "google") after(() => captureServerEvent(ANALYTICS_EVENTS.auth.googleSigninSuccess, { is_new: isNew }));
  if (unconfirmedHandle) after(() => confirmEarlierVotes(unconfirmedHandle));
}

/**
 * The welcome email, once per account: when the sign-in first linked the profile to its Supabase
 * user (`firstLink`). Best-effort, off the response path; `callService` reports a failed send.
 */
function welcomeOnFirstLink({ firstLink, profile }: SignInOutcome) {
  if (!firstLink || !profile.email) return;
  const input = { email: profile.email, firstName: profile.first_name };
  after(() => callService(sendWelcomeEmail, input).catch(() => undefined));
}

/**
 * The admin API mints codes without Supabase's per-address limit, so each address gets one email a
 * minute per surface (Supabase's own `max_frequency`), beside each action's per-IP budget. Supabase
 * worded its refusal "you can only request this after N seconds"; ours says the same.
 */
const PER_ADDRESS = { max: 1, windowMs: 60_000 };
const WAIT_FOR_EMAIL = "For security purposes, you can only request a new email once every 60 seconds. Please wait a moment and try again.";
const TOO_MANY_EMAILS = "Too many email requests from your network. Please wait a few minutes and try again.";

async function limitAddress(email: string, key: string): Promise<void> {
  try {
    await limit(`email:${email.trim().toLowerCase()}`, { key, ...PER_ADDRESS });
  } catch (error) {
    if (isAppError(error)) error.userMessage = WAIT_FOR_EMAIL;
    throw error;
  }
}

// Strict: the browser sends exactly these fields; anything else (a profile id, an email to adopt) is refused, never ignored.
const name = z.string().trim().max(100).optional();
const imageUrl = z.string().trim().max(500).optional();
const SIGN_IN_FAILED = "Authentication failed. Please try again.";
const CODE_NOT_SENT = "Couldn't send the code. Please try again.";

/** Words the refusals the flows share. */
function refusal(code: string, details?: Record<string, unknown>): string {
  if (code === "sign_in") return "Please sign in again to continue.";
  if (code === "forbidden") return details?.reason === "email_mismatch" ? "You can only sign in with your authenticated email address." : "You can only update your own profile.";
  if (code === "other_x_linked") return `Uh oh! There is already an X account (${String(details?.linked ?? "")}) linked to this email address. Please log in with that X account.`;
  if (code === "x_already_linked") return "This X account is already linked to a different email address.";
  if (code === "invalid_input") return "Your X account must share an email address to sign in.";
  return SIGN_IN_FAILED;
}

const EmailOnlyInput = z.object({ email: z.string().trim().email().max(254), first_name: name, last_name: name, image_url: imageUrl }).strict();

/**
 * The email-only sign-in. A new address: signed in (the cookie set). An address that has an account:
 * nobody is signed in and the email code is sent; the answer says so (`code_sent`).
 */
type EmailOnlyAnswer = { profile: SignedInProfile } | { code_sent: true; email: string };

export async function signInWithEmailOnly(raw: unknown): Promise<Envelope<EmailOnlyAnswer>> {
  try {
    const { input } = await guard(raw, { schema: EmailOnlyInput, limit: { key: "/api/v2/auth", max: 20 }, messages: { invalid_input: "Enter a valid email address." } });
    // An address with an account is sent the code (the service decides): its own per-address budget.
    await limitAddress(input.email, "auth:email-only");
    const origin = await requestOrigin();
    const reply = await callService(
      signInEmailOnly,
      { email: input.email, firstName: input.first_name, lastName: input.last_name, imageUrl: input.image_url, origin },
      async (r): Promise<Reply<EmailOnlyAnswer>> => {
        if (!r.ok) return { message: r.error.code === "unavailable" ? CODE_NOT_SENT : SIGN_IN_FAILED };
        if ("codeSentTo" in r.data) return { data: { code_sent: true as const, email: r.data.codeSentTo }, message: "This email has an account. We sent you a code." };
        await setIdentity(r.data.profile);
        captureSignIn("email_only", r.data.profile, true);
        return { data: { profile: r.data.profile }, message: "Signed in." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const CodeInput = z.object({ email: z.string().trim().email().max(254), first_name: name, last_name: name }).strict();

/**
 * The email code (the sign-in dialog's step one): Supabase mints it, `services/auth` sends it. The
 * names are stored on a new Supabase user only (its `user_metadata`), as before. Rate-limited by the
 * fan's IP (Supabase's sign-in budget, 30 per 5 minutes) and by the address.
 */
export async function requestEmailSignInCode(raw: unknown): Promise<Envelope<{ code_sent: true; email: string }>> {
  try {
    const { input } = await guard(raw, {
      schema: CodeInput,
      limit: { key: "auth:email-code", max: 30, windowMs: 300_000 },
      messages: { invalid_input: "Enter a valid email address.", rate_limited: TOO_MANY_EMAILS },
    });
    await limitAddress(input.email, "auth:email-code");
    const origin = await requestOrigin();
    const metadata = { brand_origin: new URL(origin).hostname, first_name: input.first_name, last_name: input.last_name };
    const reply = await callService(sendEmailSignInCode, { email: input.email, redirectTo: `${origin}/auth/callback`, metadata }, (r) =>
      r.ok ? { message: "We sent you a code." } : { message: CODE_NOT_SENT },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const EmailChangeInput = z.object({ email: z.string().trim().email().max(254) }).strict();

/**
 * The settings' email change: the new address gets Supabase's confirmation link, sent by
 * `services/auth`; following it completes the change. The viewer is signed in (the identity cookie)
 * and the Supabase access token proves whose address changes.
 */
export async function requestEmailChange(accessToken: unknown, raw: unknown): Promise<Envelope<{ email: string }>> {
  try {
    const { input } = await guard(raw, {
      schema: EmailChangeInput,
      auth: "viewer",
      limit: { key: "auth:email-change", max: 10, windowMs: 300_000 },
      messages: { invalid_input: "Please enter a valid email address.", sign_in: "Please sign in to continue.", rate_limited: TOO_MANY_EMAILS },
    });
    await limitAddress(input.email, "auth:email-change");
    const token = z.string().min(1).max(4096).safeParse(accessToken);
    const reply = await callService(sendEmailChangeLink, { accessToken: token.success ? token.data : "", newEmail: input.email, origin: await requestOrigin() }, (r) => {
      if (r.ok) return { message: `We've sent a verification email to ${r.data.email}. Please check your inbox and follow the link to complete the email change.` };
      if (r.error.code === "conflict") return { message: "That email address is already used by another account." };
      if (r.error.code === "invalid_input") return { message: r.error.details?.reason === "same_email" ? "Please enter a different email address." : "Your account has no email to change." };
      if (r.error.code === "sign_in") return { message: "Please sign in again to continue." };
      return { message: "Failed to update email. Please try again." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const NamesInput = z.object({ first_name: name, last_name: name, image_url: imageUrl, provider: z.enum(["email", "google"]).default("email") }).strict();

/** The email code (and Google, `provider: "google"`): signed in as the verified Supabase email user. */
export async function signInWithEmailCode(accessToken: unknown, raw: unknown): Promise<Envelope<{ profile: SignedInProfile }>> {
  try {
    const { input } = await guard(raw, { schema: NamesInput, limit: { key: "/api/v2/auth", max: 20 } });
    const token = z.string().min(1).max(4096).safeParse(accessToken);
    const reply = await callService(
      signInEmailCode,
      { accessToken: token.success ? token.data : "", firstName: input.first_name, lastName: input.last_name, imageUrl: input.image_url },
      async (r) => {
        if (!r.ok) return { message: refusal(r.error.code, r.error.details) };
        await setIdentity(r.data.profile, r.data.verifiedUserId);
        captureSignIn(input.provider === "google" ? "google" : "email_code", r.data.profile, r.data.newAccount, r.data.unconfirmedHandle);
        welcomeOnFirstLink(r.data);
        return { data: { profile: r.data.profile }, message: "Signed in." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const XInput = z.object({ email: z.string().trim().max(254), first_name: name, last_name: name, image_url: imageUrl }).strict();

/** X for someone not signed in: signed in as the X account Supabase verified. */
export async function signInWithX(accessToken: unknown, raw: unknown): Promise<Envelope<{ profile: SignedInProfile; had_x_handle: boolean }>> {
  try {
    const { input } = await guard(raw, { schema: XInput, limit: { key: "/api/v2/auth", max: 20 } });
    const token = z.string().min(1).max(4096).safeParse(accessToken);
    const reply = await callService(
      signInX,
      { accessToken: token.success ? token.data : "", email: input.email, firstName: input.first_name, lastName: input.last_name, imageUrl: input.image_url },
      async (r) => {
        if (!r.ok) return { message: refusal(r.error.code, r.error.details) };
        await setIdentity(r.data.profile, r.data.verifiedUserId);
        captureSignIn("x", r.data.profile, r.data.newAccount, r.data.unconfirmedHandle);
        if (!r.data.hadXHandle || r.data.newAccount) after(() => submitEffect("profile.xHandleSet", { profileId: r.data.profile.id }));
        welcomeOnFirstLink(r.data);
        return { data: { profile: r.data.profile, had_x_handle: Boolean(r.data.hadXHandle) }, message: "Signed in." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const ClaimInput = z.object({ profile_id: z.string().uuid(), first_name: name, last_name: name, image_url: imageUrl }).strict();

/** X for an email-signed-in account (the claim): the profile takes the X account Supabase verified. */
export async function claimWithX(accessToken: unknown, raw: unknown): Promise<Envelope<{ profile: SignedInProfile; had_x_handle: boolean }>> {
  try {
    const { input } = await guard(raw, { schema: ClaimInput, limit: { key: "/api/v2/auth", max: 20 } });
    const token = z.string().min(1).max(4096).safeParse(accessToken);
    const reply = await callService(
      claimX,
      { accessToken: token.success ? token.data : "", profileId: input.profile_id, firstName: input.first_name, lastName: input.last_name, imageUrl: input.image_url },
      async (r) => {
        if (!r.ok) return { message: refusal(r.error.code, r.error.details) };
        await setIdentity(r.data.profile, r.data.verifiedUserId);
        captureSignIn("x_claim", r.data.profile, r.data.newAccount, r.data.unconfirmedHandle);
        if (!r.data.hadXHandle || r.data.newAccount) after(() => submitEffect("profile.xHandleSet", { profileId: r.data.profile.id }));
        welcomeOnFirstLink(r.data);
        return { data: { profile: r.data.profile, had_x_handle: Boolean(r.data.hadXHandle) }, message: "Signed in." };
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const LinkInput = z.object({ image_url: imageUrl }).strict();

/**
 * Linking X from the settings: the viewer's profile (the identity cookie) takes the X account
 * Supabase verified for the session, folding in or into a profile that held it.
 */
export async function linkXAccount(accessToken: unknown, raw: unknown): Promise<Envelope<{ profile: SignedInProfile }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: LinkInput,
      auth: "viewer",
      limit: { key: "/api/v2/profiles", max: 20 },
      messages: { sign_in: "Please sign in to continue." },
    });
    const token = z.string().min(1).max(4096).safeParse(accessToken);
    const reply = await callService(linkX, { accessToken: token.success ? token.data : "", profileId: viewer!.profile_id, imageUrl: input.image_url }, async (r) => {
      if (!r.ok) return { message: refusal(r.error.code, r.error.details) };
      await setIdentity(r.data.profile, r.data.verifiedUserId);
      after(() => captureServerEvent(ANALYTICS_EVENTS.auth.xLinkSuccess, { merged: r.data.profile.id !== viewer!.profile_id }));
      after(() => submitEffect("profile.xHandleSet", { profileId: r.data.profile.id }));
      if (r.data.unconfirmedHandle) {
        const handle = r.data.unconfirmedHandle;
        after(() => confirmEarlierVotes(handle));
      }
      return { data: { profile: r.data.profile }, message: "X account linked." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Sign-out's server half: the identity cookie and its hint are cleared. */
export async function signOut(): Promise<Envelope<{ signed_out: true }>> {
  try {
    await guard(undefined, { schema: z.undefined(), limit: { key: "/api/v2/auth", max: 20 } });
    const reply = await callService(async () => ({ signed_out: true as const }), undefined, async () => {
      const jar = await cookies();
      jar.set(IDENTITY_COOKIE_NAME, "", { path: "/", httpOnly: true, sameSite: "lax", maxAge: 0, secure });
      jar.set(AUTH_HINT_COOKIE, "", { path: "/", sameSite: "lax", maxAge: 0, secure });
      return { message: "Signed out." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
