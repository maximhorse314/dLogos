/**
 * Data mappers: API responses → v3-dwarkesh component types
 * Types from @/lib/podcast/v3Types
 *
 * CATEGORY SOURCE — IMPORTANT: a nominee's category is NOT read from
 * `nomination_signatures.field` anymore. It is derived on read as
 * `podcasts.categories ∩ profiles.categories` (falling back to their UNION when they
 * share none, then capped) via resolveNominationCategories(). The `field` column is retained
 * but unused for display and slated for removal — see docs/tech-debt.md.
 */
import type { Podcast, PodcastNomination, Topic, RssEpisode } from "@/interfaces/podcast";
import { resolveNominationCategories, getCategoryLabel } from "@/constants/categories";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import type { PodcastActivity } from "@/lib/activity/types";
import type {
  V3Stats,
  V3Nominee,
  V3Topic,
  V3FanUser,
  V3Activity,
  V3Contributor,
} from "@/lib/podcast/v3Types";
// V3Episode and V3PodcastMeta come from the app types (supersets: episode slug/dbId
// for episode-page links + saves; `hosts` from podcast_hosts) — the prototype copies
// predate those fields. Consolidation of
// the prototype/app type split is tracked in docs/tech-debt.md.
import type { V3NomineeVoter, V3Episode, SpotlightEpisodeData, V3PodcastMeta } from "./v3Types";
import { stripHtml } from "@/utils/stripHtml";
import { inferPlatformFromUrl } from "@/lib/share/socialPlatform";

function userToV3FanUser(user: { first_name?: string; last_name?: string; x_handle?: string; image_url?: string } | undefined): V3FanUser {
  if (!user) {
    return { name: "Anonymous", handle: "", avatar: "" };
  }
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.x_handle || "Anonymous";
  const handle = user.x_handle ? (user.x_handle.startsWith("@") ? user.x_handle : `@${user.x_handle}`) : "";
  return {
    name,
    handle,
    avatar: user.image_url ?? "",
  };
}

export function mapPodcastToV3Meta(podcast: Podcast, hostImageUrl?: string): V3PodcastMeta {
  const rawLinks = podcast.social_links ?? [];
  const KNOWN_PLATFORMS = new Set([
    "website", "x", "youtube", "apple", "spotify", "substack", "rss",
    "instagram", "tiktok", "linkedin", "facebook", "discord", "twitch",
    "pinterest", "patreon", "github", "threads", "bluesky", "reddit",
    "linktree", "custom",
  ]);

  const socialLinks = rawLinks.map((l) => {
    // If a platform key was explicitly saved (e.g. from the admin modal), trust it
    const savedPlatform = (l as { platform?: string }).platform;
    let platform: V3PodcastMeta["socialLinks"][number]["platform"] = "website";

    if (savedPlatform && KNOWN_PLATFORMS.has(savedPlatform)) {
      platform = savedPlatform as V3PodcastMeta["socialLinks"][number]["platform"];
    } else {
      // Fall back to URL-based detection for legacy / predefined links
      platform = inferPlatformFromUrl(l.url) as V3PodcastMeta["socialLinks"][number]["platform"];
    }

    const entry: V3PodcastMeta["socialLinks"][number] = { name: l.name ?? "", url: l.url ?? "", platform };
    if ((l as { custom_icon_url?: string }).custom_icon_url) {
      entry.customIconUrl = (l as { custom_icon_url?: string }).custom_icon_url;
    }
    return entry;
  });

  return {
    name: podcast.name,
    host: podcast.host ?? podcast.author?.name ?? "",
    hosts: podcast.hosts ?? [],
    hostImage: hostImageUrl ?? podcast.hosts?.[0]?.image_url ?? "",
    image: podcast.image_url ?? "",
    description: stripHtml(podcast.description),
    zeitgeistBio: stripHtml(podcast.hero_description ?? podcast.description),
    genreTags: podcast.categories ?? [],
    tags: podcast.tags ?? [],
    socialLinks,
  };
}

export function mapToV3Stats(
  guestNominations: number,
  totalVotes: number,
  questionsCovered: number,
  activeFans: number = 0
): V3Stats {
  return {
    guestNominations,
    totalVotes,
    totalPledged: 0,
    questionsCovered,
    activeFans,
    ranking: 0,
  };
}

export function mapNominationsToV3Nominees(
  nominations: PodcastNomination[],
  podcastCategories: string[] = [],
): V3Nominee[] {
  return nominations.map((n, i) => {
    // x_handle is null for X-less nominees — identity falls back to the
    // profile slug, surfaced on V3Nominee.slug for links and keys.
    const rawHandle = n.x_handle || n.nominee?.x_handle || null;
    const name = n.nominee
      ? [n.nominee.first_name, n.nominee.last_name].filter(Boolean).join(" ") || rawHandle || "Guest"
      : rawHandle || "Guest";
    const xHandle = rawHandle ? (rawHandle.startsWith("@") ? rawHandle : `@${rawHandle}`) : "";
    const profileId = n.nominee_profile_id ?? null;
    const voteCount = n.votes_count ?? 0;
    const periodDelta = n.votes_count_period ?? 0;
    let trendDirection: "up" | "down" | "stable" = "stable";
    if (periodDelta > 0) trendDirection = "up";
    else if (periodDelta < 0) trendDirection = "down";

    // Category is derived on read (NOT from nomination_signatures.field):
    // podcast.categories ∩ speaker.categories, or their union when they share none.
    const categories = resolveNominationCategories(podcastCategories, n.nominee?.categories);
    // `field` is kept only to satisfy the share payload — first category's label.
    const field = categories.length > 0 ? getCategoryLabel(categories[0]) : "";
    // What the row actually renders: derived categories + this NOMINATION’s tags, as one
    // chip row. Speaker-level tags are deliberately not mixed in — they describe the
    // person, not this pairing, and belong on the speaker page.
    const taxonomy = resolveDisplayTaxonomy(categories, n.nomination_tags);

    const voters: V3NomineeVoter[] = (n.votes ?? []).slice(0, 5).map((v) => {
      const voter = v.voter;
      const voterName = voter
        ? [voter.first_name, voter.last_name].filter(Boolean).join(" ") || voter.x_handle || "Fan"
        : "Fan";
      const voterHandle = voter?.x_handle
        ? voter.x_handle.startsWith("@") ? voter.x_handle : `@${voter.x_handle}`
        : "";
      return {
        name: voterName,
        handle: voterHandle,
        avatar: voter?.image_url ?? "",
        source: v.source,
        contentUrl: v.content_url ?? null,
      };
    });

    return {
      rank: i + 1,
      name,
      xHandle,
      profileId,
      slug: n.slug ?? n.nominee?.slug ?? null,
      image: n.image_url ?? n.nominee?.image_url ?? "",
      field,
      categories,
      taxonomy,
      voteCount,
      topicCount: 0,
      trendDirection,
      trendDelta: Math.abs(periodDelta),
      nominationStatus: n.status,
      statusUrl: n.status_url ?? null,
      statusNote: n.status_note ?? null,
      badge: n.badge ?? null,
      voters,
      // Absent, not zero, when this nomination carries no money (P6a U3). Spread
      // so a nomination with no pledges has no fields at all rather than two
      // zeros a row would have to remember to hide.
      ...(typeof n.pledge_total_cents === "number" && typeof n.pledge_backer_count === "number"
        ? { pledgeTotalCents: n.pledge_total_cents, pledgeBackerCount: n.pledge_backer_count }
        : {}),
      ...(typeof n.boost_total_cents === "number" && typeof n.boost_backer_count === "number"
        ? { boostTotalCents: n.boost_total_cents, boostBackerCount: n.boost_backer_count }
        : {}),
    };
  });
}

export function mapTopicsToV3Topics(topics: Topic[]): V3Topic[] {
  return topics.map((t) => ({
    id: t.id,
    text: t.title,
    type: t.type,
    upvotes: t.votes_count ?? 0,
    submitter: userToV3FanUser(t.creator),
    guestContext: t.speaker_x_handle ? `For ${t.speaker_x_handle}` : undefined,
    // V3Topic.tags predates the taxonomy and is a plain string[] used for ad-hoc labels;
    // the taxonomy row is separate so the two cannot be confused.
    tags: [],
    taxonomy: resolveDisplayTaxonomy(t.categories, t.tags),
    // Raw ISO timestamp; the consumer formats it via TimeAgoDisplay so the
    // first paint stays SSR-stable.
    createdAt: t.created_at ?? "",
    coveredIn: undefined,
    isAiSuggested: t.source === "ai",
  }));
}

function activityActorName(actor: { name: string; x_handle?: string | null }): string {
  if (actor.name && actor.name !== "Unknown" && actor.name !== "A supporter") return actor.name;
  if (actor.x_handle) return actor.x_handle.startsWith("@") ? actor.x_handle : `@${actor.x_handle}`;
  return actor.name || "A fan";
}

export function mapActivityToV3Activity(activities: PodcastActivity[]): V3Activity[] {
  return activities.map((a) => ({
    id: a.id,
    type: a.type as V3Activity["type"],
    actor: {
      name: activityActorName(a.actor),
      handle: a.actor.x_handle ?? "",
      avatar: a.actor.image_url ?? "",
    },
    target: a.target?.name && a.target.name !== "Unknown" ? a.target.name : (a.target?.x_handle ? (a.target.x_handle.startsWith("@") ? a.target.x_handle : `@${a.target.x_handle}`) : undefined),
    detail: a.detail,
    // Raw ISO timestamp; the consumer formats it via TimeAgoDisplay so the
    // first paint stays SSR-stable.
    createdAt: a.created_at ?? "",
  }));
}

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function parseGuestFromTitle(title: string): string {
  const withMatch = title.match(/\s+with\s+([^–—-]+)/i);
  if (withMatch) return withMatch[1].trim();
  const guestMatch = title.match(/\s*[-–—]\s*(.+)$/);
  if (guestMatch) return guestMatch[1].trim();
  return "Guest";
}

/**
 * Best-effort guest name from an episode title, or null when nothing usable
 * was parsed (exported for surfaces that pair guest » podcast, e.g. the
 * episode share card). Filters the "#1117"-style episode-number artifacts.
 */
export function guestNameFromTitle(title: string): string | null {
  const raw = parseGuestFromTitle(title);
  if (!raw || raw === "Guest") return null;
  // Trim trailing episode-number segments: "Alex Hormozi - #1117" → "Alex Hormozi".
  const name = raw.replace(/\s*[-–—]\s*(?:#\s*|ep\.?\s*)?\d+\s*$/i, "").trim();
  if (!name || /^#?\d+$/.test(name)) return null;
  return name;
}

/** "2026-07-23T05:00:00.000Z" → "Jul 23, 2026". Fixed en-US locale so SSR and
 *  client render identically; unparseable input falls through unchanged. */
function formatEpisodeDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function mapRssToV3Episodes(episodes: RssEpisode[]): V3Episode[] {
  return episodes.map((ep) => ({
    id: ep.guid,
    title: ep.title,
    guestName: parseGuestFromTitle(ep.title),
    guestImage: ep.image_url ?? "",
    artworkUrl: ep.image_url ?? "",
    date: formatEpisodeDate(ep.date_published),
    duration: typeof ep.duration === "number" ? formatDuration(ep.duration) : ep.duration ?? "—",
    description: ep.description ?? "",
    listenUrl: ep.episode_url ?? ep.audio_url,
    isFeatured: false,
    // Seeded per-episode taxonomy. Both empty for a purely-RSS episode (never
    // DB-synced), which is why the card renders nothing rather than an empty chip row.
    categories: ep.categories ?? [],
    tags: ep.tags ?? [],
    slug: ep.slug ?? null,
    dbId: ep.id ?? null,
  }));
}

/**
 * Podcast-wide "Featured Fans" leaderboard, from the bundle RPC's dedicated
 * "top_fans" key (services/podcasts PodcastBundleTopFan[]) — already grouped by
 * signer_id over ALL of the podcast's nomination_signatures server-side, so
 * this mapper is a thin shape conversion, no re-aggregation.
 *
 * NOT a replacement for mapNominationsToV3Contributors in general: that
 * function's tally-from-nominations approach was only ever a fallback born of
 * the top_fans key not existing yet, and undercounts fans outside the first
 * page of nominees / outside any one nominee's most-recent signatures — see
 * the migration comment on get_podcast_page_bundle's "top_fans" key.
 */
export function mapTopFansToV3Contributors(topFans: { signer_id: string; points: number; x_handle: string | null; first_name: string | null; last_name: string | null; image_url: string | null }[]): V3Contributor[] {
  return topFans.map((f, i) => ({
    rank: i + 1,
    user: userToV3FanUser({
      first_name: f.first_name ?? undefined,
      last_name: f.last_name ?? undefined,
      x_handle: f.x_handle ?? undefined,
      image_url: f.image_url ?? undefined,
    }),
    points: f.points,
    badge: i === 0 ? "gold" : i === 1 ? "silver" : i === 2 ? "bronze" : undefined,
  }));
}

export function mapNominationsToV3Contributors(nominations: PodcastNomination[], limit = 10): V3Contributor[] {
  const voterPoints = new Map<string, { user: V3FanUser; points: number }>();

  for (const n of nominations) {
    const votes = n.votes ?? [];
    for (const vote of votes) {
      const v = (vote as { voter?: { id?: string; x_handle?: string; first_name?: string; last_name?: string; image_url?: string } }).voter;
      if (!v) continue;
      const key = v.id ?? v.x_handle ?? "";
      if (!key) continue;
      const existing = voterPoints.get(key);
      const user = userToV3FanUser(v);
      const points = (existing?.points ?? 0) + 1;
      voterPoints.set(key, { user, points });
    }
  }

  const sorted = Array.from(voterPoints.values())
    .sort((a, b) => b.points - a.points)
    .slice(0, limit);

  return sorted.map((item, i) => ({
    rank: i + 1,
    user: item.user,
    points: item.points,
    badge: i === 0 ? "gold" : i === 1 ? "silver" : i === 2 ? "bronze" : undefined,
  }));
}

function isYoutubeUrl(url?: string): boolean {
  return !!url && /youtu(\.be|be\.com)/i.test(url);
}

export function mapFirstEpisodeToSpotlight(
  episode: RssEpisode,
  podcastImage: string
): SpotlightEpisodeData {
  const guestName = mapRssToV3Episodes([episode])[0]?.guestName ?? "Guest";
  return {
    title: episode.title,
    guestName,
    guestImage: episode.image_url ?? podcastImage,
    date: formatEpisodeDate(episode.date_published),
    duration: typeof episode.duration === "number" ? formatDuration(episode.duration) : "—",
    youtubeUrl: isYoutubeUrl(episode.episode_url) ? episode.episode_url : undefined,
    audioUrl: episode.audio_url,
    insights: [],
    unansweredQuestions: [],
  };
}
