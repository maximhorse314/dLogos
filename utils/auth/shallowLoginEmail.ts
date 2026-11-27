import { saveUserInfo } from "@/utils/userStorage";
import { signInWithEmailOnly } from "@/app/_shared/auth/actions";

export interface ShallowLoginCreds {
  firstName: string;
  lastName: string;
  email: string;
}

/**
 * The email-only sign-in's two answers: signed in (a new address: its profile is stored), or the
 * address already has an account and the server sent its email code (nothing is stored; the
 * caller opens the sign-in dialog's code step, `SignInDialog` `codeSentTo`).
 */
export type ShallowLoginOutcome =
  | { status: "signed_in" }
  | { status: "code_sent"; email: string; message: string };

/**
 * The email-only sign-in (`signInWithEmailOnly`, `services/auth` `signInEmailOnly`). Trims the email
 * and names (the server lowercases the email). Throws on failure with a usable message; callers
 * handle their own UI feedback (inline error, toast, etc.).
 */
export async function shallowLoginEmail(creds: ShallowLoginCreds): Promise<ShallowLoginOutcome> {
  const email = creds.email.trim().toLowerCase();
  const first_name = creds.firstName.trim();
  const last_name = creds.lastName.trim();

  const result = await signInWithEmailOnly({ email, first_name: first_name || undefined, last_name: last_name || undefined });
  if (!result.success) throw new Error(result.message || "Sign-in failed");
  if ("code_sent" in result.data) {
    return { status: "code_sent", email: result.data.email, message: result.message ?? "This email has an account. We sent you a code." };
  }
  const profile = result.data.profile;
  saveUserInfo({
    id: profile.id,
    email: profile.email ?? email,
    first_name: profile.first_name ?? first_name,
    last_name: profile.last_name ?? last_name,
    supabase_user_id: profile.supabase_user_id ?? undefined,
    dynamic_user_id: profile.dynamic_user_id ?? undefined,
    created_at: Date.now(),
  });
  return { status: "signed_in" };
}
