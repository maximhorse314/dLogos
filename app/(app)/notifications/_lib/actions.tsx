"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { guard } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listInbox } from "@/services/notifications";
import { loadViewerProfile } from "@/app/_shared/lib/viewer/reads";
import { NotificationsInbox } from "../_components/NotificationsInbox";

/**
 * The inbox for the verified fan, with its first page, in one call and one wave. Deep sign-in only, as
 * the Pages route: the fan's Supabase access token is the proof (`guard` `fanToken`; notifications are
 * addressed to `auth.users.id`, and the identity cookie is not that proof, docs/routes/account-pages.md).
 * No session, or a profile with no Supabase user, goes back to `/`. The first page (rows, assets, unread
 * count: one statement) is read beside the profile; a failed page read shows the inbox's retry line.
 * Shares the inbox read's rate limit and bucket (60 a minute).
 */
export async function loadNotificationsInbox(accessToken: unknown) {
  const guarded = await guard({}, { schema: z.object({}), auth: "fanToken", token: accessToken, limit: { key: "/api/v2/notifications", max: 60 } }).catch(() => null);
  if (!guarded?.fanId) redirect("/");
  const profileId = guarded.fanId;
  const [profile, firstPage] = await Promise.all([
    loadViewerProfile(profileId),
    callService(listInbox, { profileId }).then(
      (r) => r.data,
      () => null,
    ),
  ]);
  const supabaseUserId = profile?.supabase_user_id;
  if (!supabaseUserId) redirect("/");
  return <NotificationsInbox supabaseUserId={supabaseUserId} initialPage={firstPage} />;
}
