import { z } from "zod";
import { isAppError } from "@/lib/errors";
import { guardRequest, ok, preflight, requireFan, routeHeaders, toResponse } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listInbox, type InboxPage } from "@/services/notifications";

/**
 * GET /api/v2/notifications: the bell's poll (`notificationsLive.ts`, `?limit=1` for the unread
 * count). Kept as a GET route: a Server Action is POST and serial, wrong for a poll. The fan is
 * their Supabase access token (`Authorization: Bearer`), as notifications are addressed to the
 * Supabase user. A background poll never answers `sign_in`: no live session (a wallet-only fan, an
 * expired token) is an empty inbox, as before. Only the inbox's own actions refuse. The writes are
 * Server Actions (`inboxActions.ts`); PATCH is gone.
 */

const Query = z.object({
  limit: z.coerce.number().int().positive().optional().catch(undefined),
  cursor: z.string().min(1).max(64).optional(),
  unread_only: z.enum(["true", "false"]).optional(),
});

const CONFIG = { schema: Query, methods: ["GET"], limit: { key: "/api/v2/notifications", max: 60 } };
const EMPTY: InboxPage = { notifications: [], unread_count: 0, next_cursor: null };

/** The fan behind the bearer token, or null when there is no live session. */
async function fanOf(request: Request): Promise<string | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  try {
    return await requireFan(token);
  } catch (error) {
    if (isAppError(error) && error.code === "sign_in") return null;
    throw error;
  }
}

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function GET(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    const fanId = await fanOf(request);
    if (!fanId) return toResponse(ok({ data: EMPTY }), { headers });
    const reply = await callService(listInbox, { profileId: fanId, limit: input.limit, cursor: input.cursor ?? null, unreadOnly: input.unread_only === "true" });
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
