import type { NominationListRow } from "./types";

/**
 * THE NOMINATION'S STATUS BADGE (spec §8.1, R2): the admin's status and the podcast index's detected
 * appearance, worked out at read time (detection never writes the nomination). First match wins:
 *   1. the admin's "appeared" (our episode page when the detection is this nomination's, else the admin's URL);
 *   2. an appearance on or after the first vote, less the grace (an episode recorded before the fans
 *      voted and released after), or with no vote or no date to compare;
 *   3. the admin's "scheduled";  4. the admin's "contacted";
 *   5. an appearance before the first vote: "on before" (the fans want them back);
 *   6. nothing.
 */

export const APPEARED_GRACE_DAYS = 7;

export type NominationBadgeKind = "appeared" | "scheduled" | "contacted" | "on_before";
export type NominationBadgeLink = { kind: "episode"; podcastSlug: string; episodeSlug: string } | { kind: "url"; url: string };

export interface NominationBadge {
  kind: NominationBadgeKind;
  /** The appearance's date (ISO), when the badge is about one. */
  on: string | null;
  link: NominationBadgeLink | null;
  /** The admin's note, shown on hover. */
  note: string | null;
}

export function nominationBadge({ status, appearance, firstVoteAt }: Pick<NominationListRow, "status" | "appearance" | "firstVoteAt">): NominationBadge | null {
  const note = status.note || null;
  const episode: NominationBadgeLink | null = appearance ? { kind: "episode", podcastSlug: appearance.podcastSlug, episodeSlug: appearance.episodeSlug } : null;
  const on = appearance?.publishedAt ?? null;
  const since = firstVoteAt ? Date.parse(firstVoteAt) - APPEARED_GRACE_DAYS * 86_400_000 : null;
  // The detection is this nomination's appearance: after the fans asked (less the grace), or nothing to compare.
  const fresh = appearance !== null && (since === null || on === null || Date.parse(on) >= since);

  if (status.status === "appeared") {
    // An older detection is not the episode the admin marked: keep their link.
    if (fresh) return { kind: "appeared", on, link: episode, note };
    return { kind: "appeared", on: null, link: status.url ? { kind: "url", url: status.url } : null, note };
  }
  if (fresh) return { kind: "appeared", on, link: episode, note };
  if (status.status === "scheduled" || status.status === "contacted") return { kind: status.status, on: null, link: null, note };
  if (appearance) return { kind: "on_before", on, link: episode, note };
  return null;
}
