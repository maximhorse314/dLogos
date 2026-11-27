// Pure URL → platform-key inference for social links that don't carry an
// explicit `platform` field (e.g. profiles.social_links / podcasts.social_links
// rows written by the seeding pipeline as plain {name, url}). The returned key
// matches SocialIcon's supported `platform` prop. Extracted from
// v3DataMappers.ts's mapPodcastToV3Meta so speaker + podcast rendering share one
// inference — do not duplicate this chain elsewhere.
export function inferPlatformFromUrl(url: string | undefined | null): string {
  const lower = (url ?? "").toLowerCase();
  if (lower.includes("twitter.com") || lower.includes("x.com")) return "x";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  if (lower.includes("podcasts.apple.com")) return "apple";
  if (lower.includes("spotify.com")) return "spotify";
  if (lower.includes("substack.com")) return "substack";
  if (lower.includes("rss")) return "rss";
  if (lower.includes("instagram.com")) return "instagram";
  if (lower.includes("tiktok.com")) return "tiktok";
  if (lower.includes("linkedin.com")) return "linkedin";
  if (lower.includes("facebook.com") || lower.includes("fb.com")) return "facebook";
  if (lower.includes("discord.gg") || lower.includes("discord.com")) return "discord";
  if (lower.includes("twitch.tv")) return "twitch";
  if (lower.includes("pinterest.com")) return "pinterest";
  if (lower.includes("patreon.com")) return "patreon";
  if (lower.includes("github.com")) return "github";
  if (lower.includes("threads.net")) return "threads";
  if (lower.includes("bsky.app") || lower.includes("bluesky")) return "bluesky";
  if (lower.includes("reddit.com")) return "reddit";
  if (lower.includes("linktr.ee") || lower.includes("linktree.com")) return "linktree";
  return "website";
}
