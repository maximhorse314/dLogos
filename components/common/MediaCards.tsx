import React from "react";
import useSWR, { useSWRConfig } from "swr";
import { YouTubeEmbed } from "@/components/petition/YouTubeEmbed";
import { EmbeddedTweet, TweetNotFound, TweetSkeleton, useTweet } from "react-tweet";
import type {
  QuotedTweet,
  Tweet as ReactTweet,
  TweetEntities,
} from "react-tweet/api";
import { TikTokEmbed } from "react-social-media-embed";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { X, Link as LinkIcon, Share2, MessageSquarePlus } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { useShare } from "@/hooks/useShare";
import { formatDistanceToNow, isValid } from "date-fns";
import { cn, isNominationMedia, getAvatarImageUrl } from "@/utils/utils";
import { profileService } from "@/services/profileService";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAccessToken } from "@/hooks/useAccessToken";
import type { MediaItem } from "@/interfaces/petition";
import type { PodcastMoment } from "@/interfaces/podcast";
import type { MediaGridItem } from "@/types/media";
import { isPodcastMoment } from "@/utils/utils";

// Embedded-media cards with no resolvable submitter (admin/AI-seeded) are
// attributed to dLogos. Matches the identity used by PostAsDlogosToggle.
const DLOGOS_CURATOR_NAME = "dLogos";
const DLOGOS_LOGO_SRC = "/dLogos_logo.svg";

function normalizeTweetEntities(
  entities: Partial<TweetEntities> | null | undefined,
): TweetEntities {
  return {
    hashtags: Array.isArray(entities?.hashtags) ? entities.hashtags : [],
    urls: Array.isArray(entities?.urls) ? entities.urls : [],
    user_mentions: Array.isArray(entities?.user_mentions)
      ? entities.user_mentions
      : [],
    symbols: Array.isArray(entities?.symbols) ? entities.symbols : [],
    ...(Array.isArray(entities?.media) ? { media: entities.media } : {}),
  };
}

function normalizeTweetForReactTweet<T extends ReactTweet | QuotedTweet>(
  tweet: T,
): T {
  const raw = tweet as T & {
    quoted_tweet?: QuotedTweet;
    text?: string | null;
    display_text_range?: unknown;
  };
  const text = raw.text ?? "";
  const textLength = Array.from(text).length;
  const range = Array.isArray(raw.display_text_range)
    ? raw.display_text_range
    : null;
  const start = Number(range?.[0]);
  const end = Number(range?.[1]);

  return {
    ...raw,
    text,
    display_text_range: [
      Number.isFinite(start) ? start : 0,
      Number.isFinite(end) ? end : textLength,
    ],
    entities: normalizeTweetEntities(raw.entities),
    ...(raw.quoted_tweet
      ? { quoted_tweet: normalizeTweetForReactTweet(raw.quoted_tweet) }
      : {}),
  } as T;
}

const SafeTweetEmbed: React.FC<{
  id: string;
  onError?: (error: unknown) => void;
}> = ({ id, onError }) => {
  const { data, error, isLoading } = useTweet(id);
  const tweet = React.useMemo(
    () => (data ? normalizeTweetForReactTweet(data) : null),
    [data],
  );

  React.useEffect(() => {
    if (error) onError?.(error);
  }, [error, onError]);

  if (isLoading) return <TweetSkeleton />;
  if (error || !tweet) return <TweetNotFound error={error} />;

  return <EmbeddedTweet tweet={tweet} />;
};

export const PendingApprovalMessage: React.FC = () => (
  <TooltipProvider>
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="absolute top-3 right-3 z-30 inline-flex items-center gap-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white text-xs font-medium px-3 py-1 rounded-full shadow-lg">
          <span>Pending Approval</span>
        </div>
      </TooltipTrigger>
      <TooltipContent className="z-50">
        The content is being reviewed by the dLogos team
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
);

export const SubmitterInfo: React.FC<{
  userId?: string;
  submitterName?: string;
  submittedAt?: string;
  submitterAvatar?: string;
  // dLogos-curated cards render the dLogos logo + "Curated by dLogos".
  isDlogos?: boolean;
}> = ({ userId, submitterName, submittedAt, submitterAvatar, isDlogos }) => {
  const isAnonymous = !isDlogos && (!userId || !submitterName);
  const displayName = isDlogos ? DLOGOS_CURATOR_NAME : submitterName;
  const avatarSrc =
    isDlogos ? DLOGOS_LOGO_SRC : !isAnonymous ? submitterAvatar : undefined;
  const timeAgo =
    submittedAt && isValid(new Date(submittedAt)) ?
      formatDistanceToNow(new Date(submittedAt), { addSuffix: true })
    : "";
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Avatar className="w-7 h-7">
            {avatarSrc ?
              <AvatarImage
                src={avatarSrc}
                alt={displayName || "Avatar"}
                className={isDlogos ? "object-contain p-0.5" : undefined}
              />
            : <AvatarFallback>
                {isAnonymous ?
                  <svg width="20" height="20" fill="none" viewBox="0 0 24 24">
                    <circle
                      cx="12"
                      cy="8"
                      r="4"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <path
                      d="M4 20c0-2.21 3.582-4 8-4s8 1.79 8 4"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  </svg>
                : displayName?.charAt(0).toUpperCase()}
              </AvatarFallback>
            }
          </Avatar>
        </TooltipTrigger>
        <TooltipContent>
          <span className="font-semibold">
            Curated by {displayName ?? "Anonymous User"}
          </span>
          {timeAgo && <span className="text-xs"> {timeAgo}</span>}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

export const MediaMetaBlock: React.FC<{
  item: MediaGridItem;
  type: string;
  url: string;
  title?: string;
  description?: string;
  contextSlug?: string;
  onShare?: () => void;
}> = ({ item, type, url, title, description, contextSlug, onShare }) => {
  // Extract submitter info — check PodcastEmbeddedMedia loosely since
  // isNominationMedia() fails when x_handle is null
  const isEmbeddedMedia = "asset_url" in item && "creator_id" in item;

  let userId: string | undefined = undefined;
  let submittedAt: string | undefined = undefined;
  let itemComment: string | undefined = undefined;
  let mediaId: string | undefined = undefined;
  // Present only for embedded-media rows the server already resolved a
  // submitter for (get_podcast_page_bundle / GET /api/v2/embedded-media both
  // LEFT JOIN profiles on creator_id) — lets this render the real name/avatar
  // on the very first (server) paint, no client fetch required.
  let presetSubmitter: import("@/interfaces/podcast").PodcastEmbeddedMedia["submitter"] = undefined;

  if (isPodcastMoment(item)) {
    userId = item.fan_id;
    submittedAt = item.created_at;
    itemComment = item.why_submitted;
  } else if (isEmbeddedMedia) {
    const em = item as import("@/interfaces/podcast").PodcastEmbeddedMedia;
    userId = em.creator_id ?? undefined;
    submittedAt = em.created_at;
    itemComment = em.description ?? undefined;
    mediaId = em.id;
    presetSubmitter = em.submitter ?? undefined;
  }

  const presetName = presetSubmitter
    ? [presetSubmitter.first_name, presetSubmitter.last_name].filter(Boolean).join(" ") ||
      (presetSubmitter.x_handle ? `@${presetSubmitter.x_handle}` : undefined)
    : undefined;
  const presetAvatar = presetSubmitter
    ? getAvatarImageUrl(presetSubmitter.image_url) ?? undefined
    : undefined;

  // Fetch the submitter's profile when userId is available AND the server
  // hasn't already resolved one — a call site without the join (e.g. an
  // older/unmigrated embedded-media caller) keeps the original client-fetch
  // fallback rather than silently losing its submitter display.
  const [profileName, setProfileName] = React.useState<string | undefined>(
    undefined
  );
  const [profileAvatar, setProfileAvatar] = React.useState<string | undefined>(
    undefined
  );

  React.useEffect(() => {
    let isMounted = true;
    if (presetSubmitter) return; // server already gave us the submitter
    if (userId) {
      profileService.getProfileById(userId).then((profile) => {
        if (!isMounted) return;
        const name =
          profile?.username ||
          profile?.first_name ||
          (profile?.email ? profile.email.split("@")[0] : undefined) ||
          "Anonymous User";
        setProfileName(name);
        setProfileAvatar(getAvatarImageUrl(profile?.image_url) ?? undefined);
      });
    } else {
      setProfileName(undefined);
      setProfileAvatar(undefined);
    }
    return () => {
      isMounted = false;
    };
  }, [userId, presetSubmitter]);

  // Embedded-media cards with no resolvable submitter (admin/AI-seeded) are
  // attributed to dLogos. Fan moments and real submitters keep their own
  // identity — an anonymous fan moment still reads "Anonymous User".
  const hasResolvedProfile = Boolean(
    presetName || (userId && profileName && profileName !== "Anonymous User"),
  );
  const isDlogosCurated = isEmbeddedMedia && !hasResolvedProfile;
  const displayName =
    isDlogosCurated ? DLOGOS_CURATOR_NAME : presetName ?? profileName ?? "Anonymous User";
  const avatar = presetSubmitter ? presetAvatar : profileAvatar;

  // Admin-only inline note editing for embedded-media cards. The "note" is the
  // card's `description` — the same field the submit/seed flows write. We keep
  // a local copy so the saved note shows instantly before SWR revalidates.
  const { isAdmin } = useIsAdmin();
  const { accessToken } = useAccessToken();
  const { mutate: globalMutate } = useSWRConfig();
  const canEditNote = isEmbeddedMedia && isAdmin && Boolean(mediaId);
  const [localNote, setLocalNote] = React.useState<string | null>(null);
  const [isEditingNote, setIsEditingNote] = React.useState(false);
  const [noteDraft, setNoteDraft] = React.useState("");
  const [savingNote, setSavingNote] = React.useState(false);

  const resolvedNote = localNote !== null ? localNote : itemComment;
  const comment = resolvedNote || description || "";

  const openNoteEditor = () => {
    setNoteDraft(comment);
    setIsEditingNote(true);
  };

  const saveNote = async () => {
    if (!mediaId || !accessToken) return;
    const next = noteDraft.trim();
    setSavingNote(true);
    try {
      const res = await fetch(`/api/v2/embedded-media/${mediaId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ description: next }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
      }
      setLocalNote(next);
      setIsEditingNote(false);
      toast({ title: "Note saved" });
      void globalMutate(
        (key) =>
          typeof key === "string" && key.startsWith("/api/v2/embedded-media"),
      );
    } catch (err) {
      toast({
        variant: "destructive",
        title: "Couldn't save note",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingNote(false);
    }
  };

  const timeAgo =
    submittedAt && isValid(new Date(submittedAt))
      ? formatDistanceToNow(new Date(submittedAt), { addSuffix: true })
      : "";

  return (
    <div className="w-full px-4 pt-3 pb-3">
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          <SubmitterInfo
            submittedAt={submittedAt}
            userId={userId}
            submitterName={displayName}
            submitterAvatar={avatar}
            isDlogos={isDlogosCurated}
          />
        </div>
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="font-medium text-gray-900 dark:text-gray-100 text-sm truncate">
            {displayName}
          </span>
          {timeAgo && (
            <span
              className="text-xs text-gray-400 dark:text-gray-500 italic flex-shrink-0"
              suppressHydrationWarning
            >
              {timeAgo}
            </span>
          )}
        </div>
        {canEditNote && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openNoteEditor();
            }}
            className="inline-flex items-center gap-1 text-gray-500 hover:text-dld-violet transition-colors text-xs flex-shrink-0"
            title={comment ? "Edit note" : "Add a note"}
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>{comment ? "Edit note" : "Add note"}</span>
          </button>
        )}
        {onShare && (
          <button
            onClick={(e) => { e.stopPropagation(); onShare(); }}
            className="inline-flex items-center gap-1 text-gray-500 hover:text-dld-violet transition-colors text-xs flex-shrink-0"
            title="Share"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </button>
        )}
      </div>
      {isEditingNote ? (
        <div className="mt-2 pl-10" onClick={(e) => e.stopPropagation()}>
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            rows={2}
            autoFocus
            placeholder="Why was this curated?"
            className="w-full rounded-md border border-gray-300 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 py-1.5 text-sm text-gray-800 dark:text-gray-200 focus:border-dld-violet focus:outline-none focus:ring-1 focus:ring-dld-violet"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void saveNote();
              }}
              disabled={savingNote}
              className="rounded-md bg-dld-violet px-3 py-1 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {savingNote ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsEditingNote(false);
              }}
              disabled={savingNote}
              className="rounded-md px-3 py-1 text-xs font-medium text-gray-500 hover:text-gray-900 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        comment && (
          <div className="text-gray-700 dark:text-gray-300 text-sm whitespace-pre-line leading-relaxed mt-2 pl-10">
            {comment}
          </div>
        )
      )}
    </div>
  );
};

export const MediaShareButtons: React.FC<{
  url: string;
  type: string;
  title?: string;
  description?: string;
  slug?: string;
  className?: string;
}> = ({
  url: shareUrl,
  type: mediaType,
  title,
  description,
  slug,
  className = "",
}) => {
  const shareText =
    title ?
      `Check out this ${mediaType}: "${title}"`
    : `Check out this ${mediaType}`;
  const { share, copied } = useShare({
    target: {
      kind: "content",
      contentType: mediaType,
      contentSlug: slug,
      title,
      url: shareUrl,
    },
    surface: "media_card",
    url: shareUrl,
    text: shareText,
  });
  const handleCopyLink = async () => {
    await share("copy_link");
    toast({
      title: "Link copied!",
      description: "Media link copied to clipboard",
    });
  };
  return (
    <div className={`flex items-center ${className}`}>
      <span className="text-xs mr-1 text-gray-500 dark:text-gray-400">
        Share:
      </span>
      <button
        onClick={handleCopyLink}
        className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
        title="Copy link"
      >
        <LinkIcon
          className={`w-4 h-4 ${copied ? "text-green-600" : "text-gray-600 dark:text-gray-400"}`}
        />
      </button>
      <button
        onClick={() => share("x")}
        className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
        title="Share on X"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-gray-700 dark:text-gray-300"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </button>
      <button
        onClick={() => share("facebook")}
        className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
        title="Share on Facebook"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-blue-600"
        >
          <path d="M9.198 21.5h4v-8.01h3.604l.396-3.98h-4V7.5a1 1 0 0 1 1-1h3v-4h-3a5 5 0 0 0-5 5v2.01h-2l-.396 3.98h2.396v8.01Z" />
        </svg>
      </button>
      <button
        onClick={() => share("whatsapp")}
        className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
        title="Share on WhatsApp"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-green-500"
        >
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.47-.148-.67.15-.198.296-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.52.149-.174.198-.298.297-.497.1-.198.05-.371-.025-.52-.074-.149-.669-1.612-.916-2.207-.241-.579-.486-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.57-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347zm-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884zm8.413-18.297A11.815 11.815 0 0011.992 0C5.438 0 .102 5.335.1 11.892c-.001 2.096.546 4.142 1.588 5.945L0 24l6.304-1.654a11.882 11.882 0 005.684 1.448h.005c6.554 0 11.89-5.335 11.892-11.893a11.821 11.821 0 00-3.48-8.413z"
          />
        </svg>
      </button>
      <button
        onClick={() => share("telegram")}
        className="flex items-center justify-center w-8 h-8 rounded-full hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors duration-200"
        title="Share on Telegram"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="text-blue-500"
        >
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.96 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.041-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
        </svg>
      </button>
    </div>
  );
};

// Edit controls (for admin/edit mode)
export function renderEditControls(
  index: number,
  onMove?: (index: number, dir: "up" | "down") => void,
  onDelete?: (index: number) => void,
  onRemove?: (index: number, type: "media") => void,
  allMediaLength?: number,
  editable?: boolean
) {
  if (!editable && !onDelete && !onMove) return null;
  return (
    <div className="absolute top-2 right-2 z-10 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
      {onMove && index > 0 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => onMove(index, "up")}
        >
          ↑
        </Button>
      )}
      {onMove && allMediaLength && index < allMediaLength - 1 && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() => onMove(index, "down")}
        >
          ↓
        </Button>
      )}
      {(onRemove || onDelete) && (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="h-8 w-8 p-0"
          onClick={() =>
            onRemove ? onRemove(index, "media") : onDelete?.(index)
          }
        >
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

// Editable fields for admin/edit mode
export function renderEditableFields(
  title: string | undefined,
  description: string | undefined,
  index: number,
  onUpdate?: (index: number, field: string, value: string) => void
) {
  if (!onUpdate) return null;
  return (
    <div className="p-3 border-t space-y-2">
      <div>
        <label className="block text-xs mb-1">Title</label>
        <input
          type="text"
          value={title || ""}
          onChange={(e) => onUpdate(index, "title", e.target.value)}
          className="w-full px-3 py-1 text-sm border border-input rounded-md"
          placeholder="Video title"
        />
      </div>
      <div>
        <label className="block text-xs mb-1">Subtext</label>
        <input
          type="text"
          value={description || ""}
          onChange={(e) => onUpdate(index, "description", e.target.value)}
          className="w-full px-3 py-1 text-sm border border-input rounded-md"
          placeholder="Video description"
        />
      </div>
    </div>
  );
}

// Media card components (YouTube, Twitter, TikTok, Instagram, Video)
export const VideoMediaCard: React.FC<any> = ({
  url,
  title,
  description,
  status,
  index,
  compact,
  renderEditControls,
  item,
  contextSlug,
  onShare,
}) => (
  <div
    key={`media-${index}`}
    className={cn(
      compact ? "relative group" : (
        "relative group break-inside-avoid inline-block w-full align-top"
      ),
      status === "pending" ? "transform transition-all duration-300" : ""
    )}
  >
    {renderEditControls?.(index)}
    <div
      className={cn(
        "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full w-full",
        status === "pending" ?
          "border-2 border-purple-600"
        : "border border-gray-200 dark:border-gray-700"
      )}
    >
      {status === "pending" && <PendingApprovalMessage />}
      <div className="relative bg-black overflow-hidden rounded-2xl">
        <video
          src={url}
          controls
          className="w-full h-auto rounded-2xl"
          preload="metadata"
          playsInline
        />
      </div>
      <MediaMetaBlock
        item={item}
        type="video"
        url={url}
        title={title}
        description={description}
        contextSlug={contextSlug}
        onShare={onShare}
      />
    </div>
  </div>
);

export const YouTubeMediaCard: React.FC<any> = ({
  url,
  title,
  description,
  status,
  index,
  contextSlug,
  renderEditControls,
  renderEditableFields,
  onUpdate,
  compact,
  item,
  onShare,
}) => {
  return (
    <div
      key={`media-${index}`}
      className={cn(
        "relative group break-inside-avoid inline-block w-full align-top"
      )}
    >
      {renderEditControls?.(index)}
      <div
        className={cn(
          "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full w-full",
          status === "pending" ?
            "border-2 border-purple-600"
          : "border border-gray-200 dark:border-gray-700"
        )}
      >
        {status === "pending" && <PendingApprovalMessage />}
        <YouTubeEmbed
          url={url}
          title={title}
          description={description}
          showTitle={!onUpdate}
        />
        {renderEditableFields?.(title, description, index)}
        <MediaMetaBlock
          item={item}
          type="youtube"
          url={url}
          title={title}
          description={description}
          contextSlug={contextSlug}
          onShare={onShare}
        />
      </div>
    </div>
  );
};

export const TwitterMediaCard: React.FC<any> = ({
  url,
  status,
  index,
  contextSlug,
  renderEditControls,
  extractTweetId,
  compact,
  item,
  onShare,
}) => {
  const tweetId = extractTweetId(url);
  if (!tweetId) return null;
  return (
    <div
      key={`media-${index}`}
      className={cn(
        "relative group break-inside-avoid inline-block w-full align-top"
      )}
    >
      {renderEditControls?.(index)}
      <div
        className={cn(
          "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full w-full",
          status === "pending" ?
            "border-2 border-purple-600"
          : "border border-gray-200 dark:border-gray-700"
        )}
      >
        {status === "pending" && <PendingApprovalMessage />}
        <div className="px-0 mt-0">
          <div className="[&>div]:!m-0 [&>div>article]:!m-0 [&>div>article]:!border-0 [&>div>article]:!rounded-2xl [&>div>article]:!shadow-none">
            <SafeTweetEmbed
              id={tweetId}
              onError={(error) => {
                console.error("Tweet loading error:", error);
              }}
            />
          </div>
        </div>
        <MediaMetaBlock
          item={item}
          type="twitter"
          url={url}
          contextSlug={contextSlug}
          onShare={onShare}
        />
      </div>
    </div>
  );
};

export const TikTokMediaCard: React.FC<any> = ({
  url,
  status,
  index,
  contextSlug,
  renderEditControls,
  compact,
  item,
  onShare,
}) => (
  <div
    key={`media-${index}`}
    className={cn(
      "relative group break-inside-avoid inline-block w-full align-top"
    )}
  >
    {renderEditControls?.(index)}
    <div
      className={cn(
        "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full",
        "w-full",
        status === "pending" ?
          "border-2 border-purple-600"
        : "border border-gray-200 dark:border-gray-700"
      )}
    >
      {status === "pending" && <PendingApprovalMessage />}
      <div className="px-0 mt-0 rounded-2xl overflow-hidden">
        <div className="[&>*]:rounded-2xl [&>*]:bg-white [&>*]:dark:bg-gray-900 [&>*]:border-0">
          <TikTokEmbed
            url={url}
            width="100%"
            height="100%"
            onError={(error) => {
              console.error("TikTok loading error:", error);
            }}
          />
        </div>
      </div>
      <MediaMetaBlock
        item={item}
        type="tiktok"
        url={url}
        contextSlug={contextSlug}
        onShare={onShare}
      />
    </div>
  </div>
);

export const RedditMediaCard: React.FC<any> = ({
  url,
  title,
  status,
  index,
  contextSlug,
  renderEditControls,
  compact,
  item,
  onShare,
}) => {
  const redditEmbedKey = url
    ? `/api/v2/oembed/reddit?url=${encodeURIComponent(url)}`
    : null;
  const { data: embedData, isLoading: loading } = useSWR<{
    title?: string;
    author_name?: string;
  }>(
    redditEmbedKey,
    async (endpoint: string) => {
      const response = await fetch(endpoint);
      if (!response.ok) {
        throw new Error("Failed to fetch Reddit embed");
      }
      return response.json();
    },
    {
      revalidateOnFocus: false,
      dedupingInterval: 300000,
      onError: (error) => {
        console.error("Reddit embed error:", error);
      },
    }
  );

  // Extract subreddit and post title from URL
  const getRedditInfo = (redditUrl: string) => {
    try {
      const urlObj = new URL(redditUrl);
      const pathParts = urlObj.pathname.split("/").filter(Boolean);
      // URL format: /r/subreddit/comments/id/title
      const subreddit = pathParts[1] || "reddit";
      const postTitle = pathParts[4]?.replace(/_/g, " ") || "";
      return { subreddit, postTitle };
    } catch {
      return { subreddit: "reddit", postTitle: "" };
    }
  };

  const { subreddit } = getRedditInfo(url);
  const displayTitle = embedData?.title || title;
  const authorName = embedData?.author_name;

  return (
    <div
      key={`media-${index}`}
      className={cn(
        "relative group break-inside-avoid inline-block w-full align-top"
      )}
    >
      {renderEditControls?.(index)}
      <div
        className={cn(
          "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full",
          "w-full",
          status === "pending" ?
            "border-2 border-purple-600"
          : "border border-gray-200 dark:border-gray-700"
        )}
      >
        {status === "pending" && <PendingApprovalMessage />}

        {/* Reddit Post Card */}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
        >
          {/* Header with Reddit logo and subreddit */}
          <div className="flex items-center gap-2 mb-3 min-w-0">
            <div className="w-6 h-6 rounded-full bg-[#FF4500] flex items-center justify-center flex-shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="white">
                <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/>
              </svg>
            </div>
            <span className="text-sm font-medium text-[#FF4500] truncate">r/{subreddit}</span>
            {authorName && (
              <>
                <span className="text-gray-400 dark:text-gray-500 flex-shrink-0">•</span>
                <span className="text-xs text-gray-500 dark:text-gray-400 truncate min-w-0">u/{authorName}</span>
              </>
            )}
          </div>

          {/* Post Title */}
          {loading ? (
            <div className="space-y-2">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded animate-pulse w-full"></div>
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded animate-pulse w-3/4"></div>
            </div>
          ) : (
            <h3 className="text-base font-medium text-gray-900 dark:text-white leading-snug">
              {displayTitle || "View post on Reddit"}
            </h3>
          )}

          {/* Footer */}
          <div className="flex items-center gap-2 mt-3 text-xs text-gray-500 dark:text-gray-400">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
            <span>reddit.com</span>
          </div>
        </a>

        <MediaMetaBlock
          item={item}
          type="reddit"
          url={url}
          title={displayTitle}
          contextSlug={contextSlug}
          onShare={onShare}
        />
      </div>
    </div>
  );
};

export const InstagramMediaCard: React.FC<any> = ({
  url,
  index,
  contextSlug,
  renderEditControls,
  compact,
  item,
  status,
  onShare,
}) => (
  <div
    key={`media-${index}`}
    className={cn(
      "relative group break-inside-avoid inline-block w-full align-top"
    )}
  >
    {renderEditControls?.(index)}
    <div
      className={cn(
        "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full",
        "w-full",
        status === "pending" ?
          "border-2 border-purple-600"
        : "border border-gray-200 dark:border-gray-700"
      )}
    >
      {status === "pending" && <PendingApprovalMessage />}
      <div className="px-0 mt-0 rounded-2xl overflow-hidden">
        <blockquote
          className="instagram-media rounded-2xl overflow-hidden"
          data-instgrm-permalink={url}
          data-instgrm-version="14"
          data-theme="dark"
          data-instgrm-captioned=""
          style={{
            background: "#000",
            border: 0,
            borderRadius: "1rem",
            boxShadow:
              "0 0 1px 0 rgba(255,255,255,0.1),0 1px 10px 0 rgba(255,255,255,0.05)",
            margin: "0",
            maxWidth: "540px",
            minWidth: "326px",
            padding: 0,
            width: "100%",
          }}
        >
          <div
            style={{
              padding: "16px",
              color: "#fff",
              textAlign: "center" as const,
              background: "#171226",
              borderRadius: "1rem",
            }}
          >
            <p>Loading Instagram post...</p>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "#1da1f2", textDecoration: "none" }}
            >
              View on Instagram
            </a>
          </div>
        </blockquote>
      </div>
      <MediaMetaBlock
        item={item}
        type="instagram"
        url={url}
        contextSlug={contextSlug}
        onShare={onShare}
      />
    </div>
  </div>
);

export const FacebookMediaCard: React.FC<any> = ({
  url,
  index,
  contextSlug,
  renderEditControls,
  compact,
  item,
  status,
  onShare,
}) => {
  // FB's fb-post plugin only accepts a fixed pixel width (350-750). Setting it
  // smaller than the column makes the header crowd into a dark stacked layout;
  // setting it wider clips. Measure the actual container width on mount and
  // bake the clamped value into data-width before FB.XFBML.parse() reads it.
  const postRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = postRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const w = parent.getBoundingClientRect().width;
    if (w <= 0) return;
    el.setAttribute("data-width", String(Math.max(350, Math.min(750, Math.floor(w)))));
  }, []);

  return (
    <div
      key={`media-${index}`}
      className={cn(
        "relative group break-inside-avoid inline-block w-full align-top"
      )}
    >
      {renderEditControls?.(index)}
      <div
        className={cn(
          "overflow-hidden rounded-2xl bg-white dark:bg-gray-900 shadow-sm flex flex-col h-full",
          "w-full",
          status === "pending" ?
            "border-2 border-purple-600"
          : "border border-gray-200 dark:border-gray-700"
        )}
      >
        {status === "pending" && <PendingApprovalMessage />}
        <div className="px-0 mt-0 rounded-2xl overflow-hidden bg-white min-h-[120px]">
          <div
            ref={postRef}
            className="fb-post"
            data-href={url}
            data-width="500"
            data-show-text="true"
          />
        </div>
        <MediaMetaBlock
          item={item}
          type="facebook"
          url={url}
          contextSlug={contextSlug}
          onShare={onShare}
        />
      </div>
    </div>
  );
};
