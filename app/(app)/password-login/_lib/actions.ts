"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { checkSitePassword } from "@/services/auth";
import { SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED, siteAccessCookieOptions } from "@/lib/auth/sitePassword";

const INVALID = "Invalid password";

/**
 * The password gate's submit (`services/auth` `checkSitePassword`): the right password sets the
 * `site-access` cookie that `proxy.ts` reads (the retired `/api/verify-password` route did the
 * same; legacy/app-router). Keeps a rate limit on the gate's path so the password cannot be
 * guessed quickly.
 */
export async function verifySitePassword(raw: unknown): Promise<Envelope<null>> {
  try {
    const { input } = await guard(raw, { schema: z.string().max(200), limit: { key: "/api/verify-password", max: 10 }, messages: { invalid_input: INVALID } });
    const reply = await callService(checkSitePassword, { password: input }, (r) => (r.ok ? { data: null, message: "Password verified! Redirecting..." } : { message: INVALID }));
    (await cookies()).set(SITE_ACCESS_COOKIE, SITE_ACCESS_GRANTED, siteAccessCookieOptions());
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
