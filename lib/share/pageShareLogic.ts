/**
 * The "Share this podcast" / "Share this speaker" section's pure half: what it shares, and
 * where (URL, message, share target, surface). Its cards are the page's stored share images
 * (`app/_shared/sections/share/PageShareCards.tsx`, the one share carousel).
 */

import { profileUrl } from "@/lib/seo/profileUrl";
import type { ShareSurface, ShareTarget } from "@/hooks/useShare";

// ── The subject ─────────────────────────────────────────────────────────────

export interface PodcastShareSubject {
  kind: "podcast";
  /** The show's UUID. Required: it is what the share event is grouped by. */
  podcastId: string;
  slug: string;
  name: string;
  imageUrl?: string | null;
  /** Only for the share message's "(@host)" tag; never for identity. */
  hostXHandle?: string | null;
}

export interface SpeakerShareSubject {
  kind: "speaker";
  profileId?: string | null;
  /** Canonical URL key. Every profile has one; the handle is the legacy fallback. */
  slug?: string | null;
  xHandle?: string | null;
  name: string;
  imageUrl?: string | null;
}

export type ShareSubject = PodcastShareSubject | SpeakerShareSubject;

// ── What is shared, and where ───────────────────────────────────────────────

export const SHARE_SECTION_SURFACE: Record<ShareSubject["kind"], ShareSurface> = {
  podcast: "podcast_share_section",
  speaker: "speaker_share_section",
};

/** The canonical page URL. `origin` is the caller's (window on the client). */
export function shareSectionUrl(subject: ShareSubject, origin: string): string {
  if (subject.kind === "podcast") return `${origin}/podcasts/${subject.slug}`;
  return `${origin}${profileUrl(subject.slug || subject.xHandle)}`;
}

/**
 * The entity, as the chokepoint's own vocabulary. It picks the `share_v1:*`
 * event from this; nothing here names one.
 */
export function shareSectionTarget(subject: ShareSubject): ShareTarget {
  if (subject.kind === "podcast") {
    return { kind: "podcast", podcastId: subject.podcastId, podcastName: subject.name, podcastSlug: subject.slug };
  }
  return {
    kind: "profile",
    profileType: "speaker",
    profileId: subject.profileId ?? undefined,
    profileSlug: subject.slug ?? undefined,
    xHandle: subject.xHandle ?? undefined,
  };
}

/** "name (@handle)" when a real host handle is on file, else the name. */
function podcastTag(subject: PodcastShareSubject): string {
  const handle = subject.hostXHandle && !/dlogos\.xyz/i.test(subject.hostXHandle) ? `@${subject.hostXHandle.replace(/^@/, "")}` : null;
  return handle ? `${subject.name} (${handle})` : subject.name;
}

/**
 * The share message, WITHOUT the URL — the chokepoint appends that per
 * platform. Same tail as the nomination section's ("Vote via @dLogosxyz"), so
 * the three share sections read as one voice.
 */
export function shareSectionText(subject: ShareSubject): string {
  if (subject.kind === "podcast") return `Say who you want on ${podcastTag(subject)}. Vote via @dLogosxyz`;
  const tag = subject.xHandle ? `@${subject.xHandle.replace(/^@/, "")}` : subject.name;
  return `Say which shows you want ${tag} on. Vote via @dLogosxyz`;
}

/** The section heading. Matches "Share this nomination" on the guest page. */
export const SHARE_SECTION_TITLE: Record<ShareSubject["kind"], string> = {
  podcast: "Share this podcast",
  speaker: "Share this speaker",
};
