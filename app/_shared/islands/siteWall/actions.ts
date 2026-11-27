"use server";

import { cookies } from "next/headers";
import { cacheLife } from "next/cache";
import { z } from "zod";
import { guard } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getPasswordProtection } from "@/services/appConfig";
import { SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED } from "@/lib/auth/sitePassword";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/** Consulted only when the `app_configs` row is missing or unreadable. */
const FORCE_PASSWORD_PROTECTION = process.env.FORCE_PASSWORD_PROTECTION === "true";

/** The `app_configs.password_protection_enabled` flag, shared by every visitor for its lifetime
 *  (a flip shows within 5 minutes); an unreadable flag is `null`, held for seconds. */
async function wallFlag(): Promise<boolean | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("password protection flag", async () => (await callService(getPasswordProtection, { envFallback: FORCE_PASSWORD_PROTECTION })).data, { page: "site-wall" });
}

/**
 * THE PREVIEW SITE WALL's question, asked once per browser session by `SiteWall` (an island only
 * non-production builds carry): does this visitor need the password? Yes when the flag is on and
 * the `site-access` cookie is not granted. A layout signal, not a security boundary: the page's
 * content is already in the HTML (docs/features/auth/playbook.md "The proxy").
 */
export async function siteWallAction(): Promise<boolean> {
  await guard({}, { schema: z.object({}), limit: { key: "site-wall", max: 60 } });
  if ((await cookies()).get(SITE_ACCESS_COOKIE)?.value === SITE_ACCESS_GRANTED) return false;
  // An unreadable flag falls back to the env, as the proxy's read did.
  return (await wallFlag()) ?? FORCE_PASSWORD_PROTECTION;
}
