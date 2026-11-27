import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { ArrowUpRight, ExternalLink, Headphones, Link2, Rss, Twitter, Youtube } from "lucide-react";
import {
  QuotedTweet,
  TweetActions,
  TweetBody,
  TweetContainer,
  TweetHeader,
  TweetInReplyTo,
  TweetInfo,
  TweetMedia,
  TweetNotFound,
  TweetReplies,
  enrichTweet,
  getMediaUrl,
  getMp4Video,
  type EnrichedTweet,
} from "react-tweet";
import type { Tweet } from "react-tweet/api";
import { FacebookPost, InstagramPost, TikTokPost, YouTubePlayer } from "../../islands/embeds";
import { TweetVideo } from "./islands/TweetVideo";
import { normalizeTweet } from "../../lib/tweet";
import { buttonVariants } from "@/components/ui/button";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { cn, extractMediaType, getAvatarImageUrl } from "@/utils/utils";
import { wellFormed } from "../../lib/text";
import { HoverTip } from "../../primitives/HoverTip";
import { tweetIdOf, type RedditEmbed } from "./load";
import { imageUrlOr, optimizedImageSrc } from "@/lib/images/renderable";

/**
 * Server copies of the cards `MediaGridBase` renders for an embedded-media
 * section (`components/common/MediaCards.tsx`, `components/petition/YouTubeEmbed.tsx`,
 * `components/podcast/v3/DiveDeeperLinkCard.tsx`). Same wrappers and classes.
 * Each card frame and its meta block are server markup; only the embed itself
 * is a client leaf (`app/_shared/islands/embeds.tsx`): the YouTube player,
 * TikTok, Instagram and Facebook (mounted when scrolled near). X is rendered on
 * the server by react-tweet from the loader's payload; Reddit stays server
 * markup with the oEmbed title/author from the loader.
 */

// ─── Shared chrome ──────────────────────────────────────────────────────────

const CARD_OUTER = "relative group break-inside-avoid inline-block w-full align-top";
const CARD_INNER =
  "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full w-full border border-gray-200 dark:border-gray-700";

const DLOGOS_CURATOR_NAME = "dLogos";
const DLOGOS_LOGO_SRC = "/dLogos_logo.svg";

/**
 * `EmbeddedTweet`'s images, routed through our own optimizer (`optimizedImageSrc`).
 *
 * react-tweet renders raw `pbs.twimg.com` <img> tags: unresized JPEG with Twitter's short cache
 * TTL and no WebP/AVIF, and an external image the visitor's browser fetches directly. Both
 * overrides keep react-tweet's own element, classes and props (only `src` changes), so the
 * embed's layout and DOM are unchanged. A video's poster is not overridable this way: see
 * `TweetWithVideoTile`. Widths are next.config.js `imageSizes`/`deviceSizes` values (the optimizer
 * rejects any other with a 400).
 */
const TWEET_AVATAR_WIDTH = 96; // rendered at 48 CSS px
const TWEET_MEDIA_WIDTH = 640;

const TWEET_COMPONENTS = {
  AvatarImg: (props: { src: string; alt: string; width: number; height: number }) => (
    // eslint-disable-next-line @next/next/no-img-element -- react-tweet owns this element's classes and sizing; the src is an optimizer URL
    <img {...props} alt={props.alt} src={optimizedImageSrc(props.src, TWEET_AVATAR_WIDTH)} loading="lazy" decoding="async" />
  ),
  MediaImg: (props: { src: string; alt: string; className?: string; draggable?: boolean }) => (
    // eslint-disable-next-line @next/next/no-img-element -- react-tweet owns this element too; the src is an optimizer URL
    <img {...props} alt={props.alt} src={optimizedImageSrc(props.src, TWEET_MEDIA_WIDTH)} loading="lazy" decoding="async" />
  ),
};

/**
 * react-tweet's `EmbeddedTweet`, composed here from its own exported parts in the same order, for two
 * reasons:
 *
 * - A video-only tweet gets `TweetVideo` where its media tile goes. react-tweet's video tile puts the
 *   poster on `<video poster>`, which loads at once and raw from `pbs.twimg.com`, and `EmbeddedTweet`
 *   hard-wires its `TweetMedia` (not overridable through `components`). Photos and mixed media keep
 *   `TweetMedia`.
 * - `TweetActions` hands the whole enriched tweet to its client copy button (`TweetActionsCopy`),
 *   about 3.6 KB of RSC payload per tweet, paid in every payload; it reads four fields
 *   (`actionsTweet`), so it gets those.
 */
function TweetWithVideoTile({ tweet: raw }: { tweet: Tweet }) {
  const media = raw.mediaDetails ?? [];
  const video = media.length === 1 && media[0].type !== "photo" && media[0].video_info ? media[0] : null;
  const mp4 = video ? getMp4Video(video) : null;
  const tweet = enrichTweet(raw);
  const ratio = video?.original_info?.width ? (100 / video.original_info.width) * video.original_info.height : 56.25;
  return (
    <TweetContainer>
      <TweetHeader tweet={tweet} components={TWEET_COMPONENTS} />
      {tweet.in_reply_to_status_id_str && <TweetInReplyTo tweet={tweet} />}
      <TweetBody tweet={tweet} />
      {video && mp4 ? (
        <div className="mt-3 overflow-hidden rounded-2xl">
          <TweetVideo
            poster={optimizedImageSrc(getMediaUrl(video, "small"), TWEET_MEDIA_WIDTH)}
            src={mp4.url}
            type={mp4.content_type}
            tweetUrl={tweet.url}
            paddingBottom={ratio}
          />
        </div>
      ) : tweet.mediaDetails?.length ? (
        <TweetMedia tweet={tweet} components={TWEET_COMPONENTS} />
      ) : null}
      {tweet.quoted_tweet && <QuotedTweet tweet={tweet.quoted_tweet} />}
      <TweetInfo tweet={tweet} />
      <TweetActions tweet={actionsTweet(tweet)} />
      <TweetReplies tweet={tweet} />
    </TweetContainer>
  );
}

/** What `TweetActions` and its client copy button read: the like and reply links, the like count,
 *  the tweet's URL. */
function actionsTweet(tweet: EnrichedTweet): EnrichedTweet {
  const { favorite_count, like_url, reply_url, url } = tweet;
  return { favorite_count, like_url, reply_url, url } as EnrichedTweet;
}

/** The row's "3 days ago", computed by the loader (`load.ts`) with the rows. */
const timeAgoOf = (item: PodcastEmbeddedMedia) => (item as PodcastEmbeddedMedia & { time_ago?: string }).time_ago ?? "";

/** `MediaMetaBlock` for an embedded-media row: the joined submitter, or
 *  "dLogos" for admin/AI-seeded rows with no resolvable profile. */
function MetaBlock({ item }: { item: PodcastEmbeddedMedia }) {
  const submitter = item.submitter ?? undefined;
  const presetName = submitter
    ? [submitter.first_name, submitter.last_name].filter(Boolean).join(" ") ||
      (submitter.x_handle ? `@${submitter.x_handle}` : undefined)
    : undefined;
  const isDlogos = !presetName;
  const displayName = isDlogos ? DLOGOS_CURATOR_NAME : presetName;
  const rawAvatar = isDlogos ? DLOGOS_LOGO_SRC : (submitter ? getAvatarImageUrl(submitter.image_url) : null);
  const avatarSrc = rawAvatar ? imageUrlOr(rawAvatar, "") : "";
  const timeAgo = timeAgoOf(item);
  const comment = item.description || "";

  return (
    <div className="w-full px-4 pt-3 pb-3">
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          <HoverTip
            className="flex"
            label={
              <>
                <span className="font-semibold">Curated by {displayName}</span>
                {timeAgo && <span className="text-xs"> {timeAgo}</span>}
              </>
            }
          >
            <span className="relative flex shrink-0 overflow-hidden rounded-full w-7 h-7">
              {!isDlogos && (
                <span className="flex h-full w-full items-center justify-center rounded-full bg-muted">
                  {wellFormed((displayName ?? "").charAt(0).toUpperCase())}
                </span>
              )}
              {avatarSrc && (
                <AvatarPhoto
                  src={avatarSrc}
                  width={28}
                  height={28}
                  alt={isDlogos ? displayName : ""}
                  className={cn("aspect-square h-full w-full", isDlogos ? "object-contain p-0.5" : "absolute inset-0")}
                />
              )}
            </span>
          </HoverTip>
        </div>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="font-medium text-gray-900 dark:text-gray-100 text-sm truncate">{displayName}</span>
          {timeAgo && <span className="text-xs text-gray-400 dark:text-gray-500 italic flex-shrink-0">{timeAgo}</span>}
        </div>
      </div>
      {comment && (
        <div className="text-gray-700 dark:text-gray-300 text-sm whitespace-pre-line leading-relaxed mt-2 pl-10">{comment}</div>
      )}
    </div>
  );
}

// ─── YouTube ────────────────────────────────────────────────────────────────

function youTubeIdOf(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/,
    /youtube\.com\/watch\?.*v=([^&\n?#]+)/,
    /youtube\.com\/shorts\/([^&\n?#]+)/,
  ];
  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

function YouTubePoster({ url, title }: { url: string; title?: string }) {
  const videoId = youTubeIdOf(url);
  if (!videoId) {
    return (
      <div className="rounded-xl border bg-card text-card-foreground shadow p-4 border-dashed border-2">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <p className="text-sm font-medium text-gray-900 dark:text-white">{title ?? "YouTube Video"}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Unable to load video.</p>
          </div>
          <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ExternalLink className="h-4 w-4 mr-1" />
            Open
          </a>
        </div>
      </div>
    );
  }
  return <YouTubePlayer url={url} videoId={videoId} title={title} />;
}

// ─── Reddit ─────────────────────────────────────────────────────────────────

function subredditOf(url: string): string {
  try {
    return new URL(url).pathname.split("/").filter(Boolean)[1] || "reddit";
  } catch {
    return "reddit";
  }
}

const REDDIT_PATH =
  "M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z";

// ─── The card switch (MediaGridBase.renderMediaItem) ────────────────────────

export function MediaCard({
  item,
  tweets,
  reddit,
}: {
  item: PodcastEmbeddedMedia;
  tweets: Record<string, Tweet | undefined>;
  reddit: Record<string, RedditEmbed>;
}) {
  const url = item.asset_url ?? "";
  const title = item.description ?? undefined;

  switch (extractMediaType(url)) {
    case "video":
      // `VideoMediaCard`: a direct media file in the native player.
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <div className="relative bg-black overflow-hidden rounded-2xl">
              <video src={url} controls className="w-full h-auto rounded-2xl" preload="metadata" playsInline />
            </div>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    case "youtube":
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <YouTubePoster url={url} title={title} />
            <MetaBlock item={item} />
          </div>
        </div>
      );
    case "twitter": {
      const tweetId = tweetIdOf(url);
      if (!tweetId) return null;
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <div className="px-0 mt-0">
              <div className="[&>div]:!m-0 [&>div>article]:!m-0 [&>div>article]:!border-0 [&>div>article]:!rounded-2xl [&>div>article]:!shadow-none">
                {tweets[tweetId] ? (
                  <TweetWithVideoTile tweet={normalizeTweet(tweets[tweetId]!)} />
                ) : (
                  <TweetNotFound />
                )}
              </div>
            </div>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    }
    case "tiktok":
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <div className="px-0 mt-0 rounded-2xl overflow-hidden">
              <div className="[&>*]:rounded-2xl [&>*]:bg-white [&>*]:dark:bg-gray-900 [&>*]:border-0">
                <TikTokPost url={url} />
              </div>
            </div>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    case "instagram":
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <div className="px-0 mt-0 rounded-2xl overflow-hidden">
              <InstagramPost url={url} />
            </div>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    case "reddit": {
      const embed = reddit[url] ?? {};
      const displayTitle = embed.title || title;
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="block p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
              <div className="flex items-center gap-2 mb-3 min-w-0">
                <div className="w-6 h-6 rounded-full bg-[#FF4500] flex items-center justify-center flex-shrink-0">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                    <path d={REDDIT_PATH} />
                  </svg>
                </div>
                <span className="text-sm font-medium text-[#FF4500] truncate">r/{subredditOf(url)}</span>
                {embed.author_name && (
                  <>
                    <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">•</span>
                    <span className="text-xs text-gray-500 dark:text-gray-400 truncate min-w-0">u/{embed.author_name}</span>
                  </>
                )}
              </div>
              <h3 className="text-base font-medium text-gray-900 dark:text-white leading-snug">{displayTitle || "View post on Reddit"}</h3>
              <div className="flex items-center gap-2 mt-3 text-xs text-gray-500 dark:text-gray-400">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
                <span>reddit.com</span>
              </div>
            </a>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    }
    case "facebook":
      return (
        <div className={CARD_OUTER}>
          <div className={CARD_INNER}>
            <div className="px-0 mt-0 rounded-2xl overflow-hidden bg-white min-h-[120px]">
              <FacebookPost url={url} />
            </div>
            <MetaBlock item={item} />
          </div>
        </div>
      );
    default:
      return null;
  }
}

// ─── Link card (DiveDeeperLinkCard) ─────────────────────────────────────────

function linkIconConfig(url: string): { icon: React.ReactNode; iconClass: string } {
  const lower = url.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return { icon: <Youtube className="w-5 h-5" />, iconClass: "text-red-500" };
  if (lower.includes("twitter.com") || lower.includes("x.com")) return { icon: <Twitter className="w-5 h-5" />, iconClass: "text-sky-500" };
  if (lower.includes("spotify.com")) return { icon: <Headphones className="w-5 h-5" />, iconClass: "text-green-500" };
  if (lower.includes("podcasts.apple.com")) return { icon: <Headphones className="w-5 h-5" />, iconClass: "text-purple-500" };
  if (lower.includes("substack.com")) return { icon: <Rss className="w-5 h-5" />, iconClass: "text-orange-500" };
  return { icon: <Link2 className="w-5 h-5" />, iconClass: "text-gray-400 dark:text-gray-500" };
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function LinkCard({ url, description }: { url: string; description?: string | null }) {
  const iconConfig = linkIconConfig(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm p-4 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] hover:border-dld-violet/30 hover:shadow-sm dark:hover:shadow-none transition-all duration-200"
    >
      <div className="flex items-top gap-2.5 mb-2.5">
        <span className={`shrink-0 transition-colors duration-200 ${iconConfig.iconClass}`}>{iconConfig.icon}</span>
        <span className="flex-1 text-base leading-none text-gray-800 dark:text-gray-100 truncate group-hover:text-gray-900 dark:group-hover:text-white transition-colors duration-200">
          {domainOf(url)}
        </span>
        <ArrowUpRight className="w-4 h-4 mt-[1px] shrink-0 text-gray-300 dark:text-gray-600 group-hover:text-dld-violet/70 transition-colors duration-200" />
      </div>
      {description && (
        <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed line-clamp-3 group-hover:text-gray-600 dark:group-hover:text-gray-300 transition-colors duration-200">
          {description}
        </p>
      )}
    </a>
  );
}
