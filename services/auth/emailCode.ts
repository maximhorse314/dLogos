import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { backendSupabaseAdminAuth, throwOnAuthOutage } from "@/services/backendAuthService";
import { sendCodeEmail } from "./emails";
import type { CodeSent, SendEmailCodeInput } from "./types";

/**
 * THE EMAIL SIGN-IN CODE: Supabase Auth mints it, we send it (docs/features/auth/architecture.md).
 * `auth.admin.generateLink({ type: "magiclink" })` makes the user when the address has none (with
 * `metadata` as its `user_metadata`), stores the code and answers it; `emails.ts` sends it from our
 * server. The browser still verifies with `verifyOtp({ type: "email" })`, which accepts both a new
 * user's code (a sign-up's confirmation token) and an existing user's (a magic link's). The admin API
 * skips Supabase's per-address resend limit, so the actions rate-limit by IP and by address.
 * Server-only: the sign-in dialog reaches it through `requestEmailSignInCode`.
 */

/** A link Supabase did not mint: Auth down is `internal` ("try again"), anything else `unavailable`. */
export function refusedLink(error: { message: string; status?: number; name?: string } | null): never {
  throwOnAuthOutage(error);
  throw new AppError("unavailable", { details: { reason: error?.message ?? "no_link" } });
}

/** THE email sign-in step one: the six-digit code to `email`. */
export async function sendEmailSignInCode(_db: Db, { email, redirectTo, metadata }: SendEmailCodeInput): Promise<CodeSent> {
  const { data, error } = await backendSupabaseAdminAuth().generateLink({ type: "magiclink", email, options: { data: metadata, redirectTo } });
  const code = data?.properties?.email_otp;
  if (error || !code) refusedLink(error);
  await sendCodeEmail(email, code, typeof metadata?.brand_origin === "string" ? metadata.brand_origin : null);
  return { code_sent: true as const, email };
}
