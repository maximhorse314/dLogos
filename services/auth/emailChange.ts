import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { backendSupabaseAdminAuth } from "@/services/backendAuthService";
import { refusedLink } from "./emailCode";
import { sendEmailChangeEmail } from "./emails";
import { verifiedUser } from "./flows";

/**
 * The settings' email change: the verified user's new address gets Supabase's confirmation link
 * (`email_change_new`; the project confirms the new address only, `double_confirm_changes = false`).
 * Following it makes the change in Supabase Auth and lands on the site URL, as `auth.updateUser` did.
 */
export async function sendEmailChangeLink(_db: Db, input: { accessToken: string; newEmail: string; origin: string }): Promise<{ email: string }> {
  const user = await verifiedUser(input.accessToken);
  const newEmail = input.newEmail.trim().toLowerCase();
  if (!user.email) throw new AppError("invalid_input", { details: { reason: "no_email" } });
  if (user.email.toLowerCase() === newEmail) throw new AppError("invalid_input", { details: { reason: "same_email" } });
  const { data, error } = await backendSupabaseAdminAuth().generateLink({ type: "email_change_new", email: user.email, newEmail });
  if ((error as { code?: string } | null)?.code === "email_exists") throw new AppError("conflict", { details: { reason: "email_exists" } });
  const actionLink = data?.properties?.action_link;
  if (error || !actionLink) refusedLink(error);
  await sendEmailChangeEmail(newEmail, actionLink, new URL(input.origin).hostname);
  return { email: newEmail };
}
