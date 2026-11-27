import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { rethrowNextErrors } from "@/lib/errors/next";
import { callService } from "@/lib/services/callService";
import { listInbox } from "@/services/notifications";
import { INBOX_FIT_ID, INBOX_FIT_LANDED, INBOX_FIT_ROOT, inboxFitVars } from "./inboxFit";

/**
 * THE NOTIFICATIONS PAGE'S ONE VIEWER HOLE: `fit`, the inbox skeleton's fit for the signed-in fan
 * (`inboxFit.ts`), a sub-500 B `<style>` streamed in the page's own response, so the skeleton has the
 * inbox's height from the first paint. It reads the fan's first page by the identity cookie's profile and
 * writes layout numbers only (how tall the list part is): the inbox itself is still read in the browser
 * with the fan's Supabase token (`InboxView`), the one proof of a fan's notifications. Every answer shows
 * the bones (`INBOX_FIT_LANDED`); a failed read keeps the default skeleton. Request time only
 * (`connection()` before the read).
 */
export const notificationsViewerHoles: PageHoleRenderer = async (hole, viewer) => {
  if (hole.id !== "fit" || !viewer.identity) return null;
  await connection();
  try {
    const { data: page } = await callService(listInbox, { profileId: viewer.identity.profile_id });
    return <SkeletonFitStyle root={INBOX_FIT_ROOT} id={INBOX_FIT_ID} vars={inboxFitVars(page, new Date())} />;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[notifications] skeleton fit failed", error);
    return null;
  }
};

/** The hole's answer when there is no fit (signed out, a failed read): the bones show at their defaults. */
export function InboxFitLanded() {
  return <SkeletonFitStyle root={INBOX_FIT_ROOT} id={INBOX_FIT_ID} vars={INBOX_FIT_LANDED} />;
}
