import type { HottestNomination } from "@/hooks/useHottestNominees";
import type { HottestSigner } from "@/hooks/useHottestSigners";
import type { V3Activity, V3Contributor } from "@/prototypes/v3-dwarkesh/components/types";
import type { Topic } from "@/interfaces/podcast";
import { generateDisplayName, extractNameFromXHandle, formatCompactNumber } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import type { DreamGuest } from "./types";

// --- Activity Feed Mapping ---

/** Convert a HottestNomination into a V3Activity for the activity ticker */
export function nominationToActivity(nomination: HottestNomination, index: number): V3Activity {
  const nomineeName = nomination.nominee
    ? generateDisplayName({
        first_name: nomination.nominee.first_name ?? undefined,
        last_name: nomination.nominee.last_name ?? undefined,
        x_handle: nomination.nominee.x_handle ?? undefined,
      })
    : extractNameFromXHandle(nomination.x_handle);

  const podcastName = nomination.podcast?.name || "a podcast";

  return {
    id: `activity-${nomination.x_handle}-${nomination.top_podcast_id}-${index}`,
    type: "vote",
    actor: {
      name: "A fan",
      handle: "",
      avatar: "",
    },
    target: nomineeName,
    detail: `on ${podcastName} — ${nomination.votes_count} total votes`,
    createdAt: formatRelativeTime(nomination.latest_signed_at),
  };
}

/** Format a date string as relative time (e.g., "2h ago", "3d ago") */
function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return `${Math.floor(diffDays / 7)}w ago`;
}

// --- Velocity / Trend ---

export interface VelocityInfo {
  direction: "up" | "down" | "stable";
  delta: number;
  label: string;
}

/** Compute velocity info from a HottestNomination */
export function computeVelocity(nomination: HottestNomination): VelocityInfo {
  const delta = nomination.votes_count_period || 0;
  if (delta > 0) {
    return { direction: "up", delta, label: `+${delta} this week` };
  }
  if (delta < 0) {
    return { direction: "down", delta: Math.abs(delta), label: `${delta} this week` };
  }
  return { direction: "stable", delta: 0, label: "No change" };
}

// --- Nominee Display Helpers ---

/** Get display name for a nomination */
export function getNomineeName(nomination: HottestNomination): string {
  if (nomination.nominee) {
    return generateDisplayName({
      first_name: nomination.nominee.first_name ?? undefined,
      last_name: nomination.nominee.last_name ?? undefined,
      x_handle: nomination.nominee.x_handle ?? undefined,
    });
  }
  return extractNameFromXHandle(nomination.x_handle);
}

/** Get proxied image URL for a nominee */
export function getNomineeImage(nomination: HottestNomination): string {
  return imageUrlOr(nomination.nominee?.image_url, "/placeholder-avatar.png");
}

/** Get the link for a nomination */
export function getNominationHref(nomination: HottestNomination): string {
  if (nomination.podcast?.slug && nomination.x_handle) {
    return `/podcasts/${nomination.podcast.slug}/guests/${nomination.x_handle.replace("@", "")}`;
  }
  return "/podcasts/nominate";
}

// --- Template-Generated AI Snippets ---

/** Generate a "why this guest" snippet from nomination data (template, not LLM) */
export function generateNominationSnippet(nomination: HottestNomination): string {
  const name = getNomineeName(nomination);
  const podcastName = nomination.podcast?.name;
  const voteCount = nomination.votes_count || 0;
  const podcastCount = nomination.podcast_count || 0;

  // Try to extract field from nominee bio or use a generic descriptor
  const field = nomination.nominee?.bio
    ? nomination.nominee.bio.split(/[.,;]/)[0].trim().slice(0, 50)
    : null;

  if (podcastCount > 1 && field) {
    return `${field} — nominated by ${formatCompactNumber(voteCount)} fans across ${podcastCount} podcasts`;
  }
  if (podcastCount > 1) {
    return `Nominated by ${formatCompactNumber(voteCount)} fans across ${podcastCount} podcasts`;
  }
  if (field && podcastName) {
    return `${field} — ${formatCompactNumber(voteCount)} fans want them on ${podcastName}`;
  }
  if (podcastName) {
    return `${formatCompactNumber(voteCount)} fans want to see this conversation on ${podcastName}`;
  }
  return `${formatCompactNumber(voteCount)} fans have voted for this nomination`;
}

/** Generate an Editor's Pick rationale from the top nominee data */
export function generateEditorPickRationale(
  nomination: HottestNomination,
  topTopic?: Topic | null
): string {
  const name = getNomineeName(nomination);
  const voteCount = nomination.votes_count || 0;
  const podcastCount = nomination.podcast_count || 0;

  let sentence = `${name} has been the most requested guest`;
  if (podcastCount > 1) {
    sentence += ` across ${podcastCount} podcasts`;
  }
  sentence += `, with ${formatCompactNumber(voteCount)} total votes`;

  if (topTopic) {
    sentence += `. Fans are especially interested in: "${topTopic.title.slice(0, 80)}${topTopic.title.length > 80 ? "..." : ""}"`;
  }

  return sentence + ".";
}

/** Generate a trending narrative for the platform pulse banner */
export function generateTrendingNarrative(
  topNominee: HottestNomination | null,
  topTopic: Topic | null
): string {
  const parts: string[] = [];

  if (topNominee) {
    const name = getNomineeName(topNominee);
    const delta = topNominee.votes_count_period || 0;
    const podcastCount = topNominee.podcast_count || 0;

    if (delta > 0) {
      parts.push(`${name} surged ${delta} votes`);
      if (podcastCount > 1) {
        parts.push(`after being nominated across ${podcastCount} podcasts`);
      }
    }
  }

  if (topTopic) {
    const topicPreview = topTopic.title.slice(0, 60) + (topTopic.title.length > 60 ? "..." : "");
    parts.push(`Top fan question: "${topicPreview}"`);
  }

  return parts.join(". ") + (parts.length ? "." : "");
}

// --- Community Champions Mapping ---

/** Convert a HottestSigner into a V3Contributor for the leaderboard */
export function mapSignerToChampion(signer: HottestSigner, rank: number): V3Contributor {
  const name = signer.display_name ||
    [signer.first_name, signer.last_name].filter(Boolean).join(" ") ||
    signer.email?.split("@")[0] ||
    "Anonymous";

  return {
    rank,
    user: {
      name,
      handle: signer.signer?.x_handle || "",
      avatar: signer.signer?.image_url || "",
    },
    points: signer.signatures_count || 0,
    badge: rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : undefined,
  };
}

// --- Dream Guest Seed Data ---

export const DREAM_GUESTS: DreamGuest[] = [
  {
    id: "dg-1",
    guestName: "Jensen Huang",
    field: "AI & Computing",
    podcastName: "Lex Fridman Podcast",
    rationale: "The architect of the AI revolution — his vision for computing's future would make a legendary deep-dive.",
  },
  {
    id: "dg-2",
    guestName: "Françoise Bettencourt Meyers",
    field: "Business & Tech",
    podcastName: "Acquired",
    rationale: "The world's richest woman running L'Oréal's tech transformation — a story rarely told in long form.",
  },
  {
    id: "dg-3",
    guestName: "Demis Hassabis",
    field: "AI & Neuroscience",
    podcastName: "Dwarkesh Podcast",
    rationale: "DeepMind's founder bridging neuroscience and AI — the perfect Dwarkesh deep-dive candidate.",
  },
  {
    id: "dg-4",
    guestName: "Mira Murati",
    field: "AI & Engineering",
    podcastName: "The Knowledge Project",
    rationale: "Former OpenAI CTO on building AGI responsibly — a conversation fans have been requesting for months.",
  },
  {
    id: "dg-5",
    guestName: "Patrick Collison",
    field: "Technology & Progress",
    podcastName: "Invest Like the Best",
    rationale: "Stripe's co-founder on progress studies, fast-growing companies, and the future of the internet economy.",
  },
  {
    id: "dg-6",
    guestName: "Lisa Su",
    field: "Semiconductors",
    podcastName: "All-In Podcast",
    rationale: "AMD's CEO who engineered one of tech's greatest turnarounds — her strategic mind would electrify the pod.",
  },
  {
    id: "dg-7",
    guestName: "Dario Amodei",
    field: "AI Safety",
    podcastName: "Dwarkesh Podcast",
    rationale: "Anthropic's CEO on the race to build safe AI — one of the most consequential conversations of our time.",
  },
  {
    id: "dg-8",
    guestName: "Gwynne Shotwell",
    field: "Aerospace",
    podcastName: "Lex Fridman Podcast",
    rationale: "SpaceX's president on scaling rocket reusability — the operational genius behind Musk's vision.",
  },
];

// --- Freshness Helpers ---

/** Check if a podcast has a recent episode (within N days) */
export function hasRecentEpisode(podcast: { newest_episode_pub_at?: string }, days: number = 7): boolean {
  if (!podcast.newest_episode_pub_at) return false;
  const pubDate = new Date(podcast.newest_episode_pub_at);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  return pubDate >= cutoff;
}
