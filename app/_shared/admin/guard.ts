import { z } from "zod";
import type { ErrorCode } from "@/lib/errors";
import { HubEntityRefSchema } from "@/schemas/adminHub";

/**
 * WHO MAY CALL AN ADMIN SERVER ACTION.
 *
 * Every admin action runs `guard(raw, { auth: "hub" | "admin", token, limit, messages: HUB_MESSAGES })`
 * (the deep access token, never the identity cookie: the email-only login can mint it); the per-page
 * grant is the service's (`services/admin` `requireHubRole`). Each refusal is the envelope `hubAction`
 * (components/admin/hub/data/hubFetch.ts) maps to its sentence.
 */

/** The hub's wording for guard's refusals (the codes stay the registry's). */
export const HUB_MESSAGES: Partial<Record<ErrorCode, string>> = {
  sign_in: "Your session has expired. Sign out and sign in again.",
  forbidden: "This account can't manage this page.",
  invalid_input: "That page could not be identified. Reload and try again.",
};

/** The page a hub action is about. */
export const PageInput = z.object({ ref: HubEntityRefSchema });
