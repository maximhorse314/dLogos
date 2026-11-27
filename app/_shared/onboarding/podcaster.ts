/**
 * Onboarding's podcaster branch ("I'm a podcaster"): the fan finds their show, then books a call
 * with Brian to claim it. No email form: the call is the claim.
 */

import { TEAM_MEMBER } from "@/lib/podcasters/data";

/** Brian's booking page: `TEAM_MEMBER`'s, the one the claim dialog and the host pages book through. */
export const PODCAST_PARTNER_CALL_URL = TEAM_MEMBER.calUrl;

/**
 * The booking link, with the show they picked in the booking's notes (cal.com prefills its form
 * from `?notes=`), so Brian sees which page the call is about. No show: the bare link.
 */
export function bookCallHref(podcastName: string | null | undefined): string {
  const name = podcastName?.trim();
  if (!name) return PODCAST_PARTNER_CALL_URL;
  return `${PODCAST_PARTNER_CALL_URL}?notes=${encodeURIComponent(`Podcast: ${name}`)}`;
}
