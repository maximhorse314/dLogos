import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { SITE_PASSWORD } from "@/lib/auth/sitePassword";

/**
 * The password gate (`/password-login`, `proxy.ts`): is this the site's password? `invalid_password`
 * when not. Setting the `site-access` cookie is the caller's (a response concern).
 */
export async function checkSitePassword(_db: Db, { password }: { password: string }): Promise<{ granted: true }> {
  if (password !== SITE_PASSWORD) throw new AppError("invalid_password");
  return { granted: true };
}
