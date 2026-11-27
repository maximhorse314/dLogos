import { headers } from "next/headers";
import type { SlackMeta } from "@/services/feedback";
import type { ServerIdentity } from "@/utils/serverIdentity";

/**
 * Who sent a feedback, inquiry or suggestion action, from its own request: the page (referer), the
 * user agent, plus what `guard` already resolved (the client IP, the identity cookie's viewer). The
 * result is both the service's `FeedbackSender` and the Slack message's sender. Server Actions only.
 */
export async function requestSender(guarded: { viewer: ServerIdentity | null; ip: string }): Promise<SlackMeta> {
  const h = await headers();
  const { viewer, ip } = guarded;
  return {
    profileId: viewer?.profile_id ?? null,
    pageUrl: h.get("referer") ?? "unknown",
    userAgent: h.get("user-agent") ?? "unknown",
    ip,
    user: viewer ? { email: viewer.email, name: viewer.x_handle ?? "" } : null,
  };
}
