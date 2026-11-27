import * as React from "react";
import type { MediaGridItem } from "@/types/media";
import {
  VideoMediaCard,
  YouTubeMediaCard,
  TwitterMediaCard,
  TikTokMediaCard,
  InstagramMediaCard,
  RedditMediaCard,
  FacebookMediaCard,
  renderEditControls,
  renderEditableFields,
} from "./MediaCards";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { extractMediaType, isMediaItem, isPodcastMoment, isKOLMoment, isNominationMedia } from "@/utils/utils";

// Declare Instagram embed window property
declare global {
  interface Window {
    instgrm?: {
      Embeds: {
        process: () => void;
      };
    };
    FB?: {
      init: (params: { xfbml?: boolean; version: string }) => void;
      XFBML?: {
        parse: (element?: HTMLElement) => void;
      };
    };
    fbAsyncInit?: () => void;
  }
}

export interface BaseGridProps<T> {
  items?: T[];
  unapprovedItems?: T[];
  className?: string;
  editable?: boolean;
  onReorder?: (items: T[]) => void;
  onRemove?: (index: number, type: string) => void;
  maxColumns?: 1 | 2 | 3;
  onDelete?: (index: number) => void;
  onMove?: (index: number, direction: "up" | "down") => void;
  onUpdate?: (index: number, field: string, value: string) => void;
  limitItems?: number;
  showDiveDeeper?: boolean;
  useMasonry?: boolean;
  compact?: boolean;
  preserveOrder?: boolean; // When true, preserves the order of items as passed in (no sorting)
  rowOrder?: boolean; // When true, uses CSS Grid (row-first) instead of CSS columns (column-first)
  onShareItem?: (url: string, type: string, title?: string) => void;
  // Extra rendered nodes (e.g. link cards) to interleave at the end of the
  // same masonry/grid container. Each is wrapped in the same break-inside-avoid
  // wrapper as media items, so they participate in the column flow.
  extraItems?: React.ReactNode[];
}

interface MediaGridBaseProps extends BaseGridProps<MediaGridItem> {
  contextSlug?: string;
  currentUserId?: string | null;
}

export const MediaGridBase: React.FC<MediaGridBaseProps> = ({
  items = [],
  unapprovedItems = [],
  className = "",
  editable = false,
  onReorder,
  onRemove,
  maxColumns = 3,
  onDelete,
  onMove,
  onUpdate,
  limitItems,
  contextSlug,
  showDiveDeeper = true,
  useMasonry = false,
  compact = false,
  currentUserId = null,
  preserveOrder = false,
  rowOrder = false,
  onShareItem,
  extraItems,
}: MediaGridBaseProps) => {
  // TODO simplify this when removing podcast and kol moments
  
  // If preserveOrder is true, use items as-is without sorting
  // Otherwise, sort media items by index, and podcast/KOL moments by submission date
  const approvedSorted = preserveOrder 
    ? items 
    : items.toSorted((a, b) => {
        if (isMediaItem(a) && isMediaItem(b))
          return (a.index ?? 0) - (b.index ?? 0);
        else if (isPodcastMoment(a) && isPodcastMoment(b)) {
          return (
            new Date(a.created_at ?? 0).getTime() -
            new Date(b.created_at ?? 0).getTime()
          );
        }
        else if (isKOLMoment(a) && isKOLMoment(b)) {
          return (
            new Date(a.created_at ?? 0).getTime() -
            new Date(b.created_at ?? 0).getTime()
          );
        }
        else if (isNominationMedia(a) && isNominationMedia(b)) {
          return (
            new Date(a.created_at ?? 0).getTime() -
            new Date(b.created_at ?? 0).getTime()
          );
        }
        return 0;
      });

  const approvedCount = approvedSorted.length;

  const unapprovedMediaFromCurrentUser = unapprovedItems.filter((item) => {
    if (isPodcastMoment(item)) return item.fan_id === currentUserId;
    if (isKOLMoment(item)) return item.fan_id === currentUserId;
    if (isNominationMedia(item)) return item.creator_id === currentUserId;
    // MediaItem doesn't have userId, so include all
    return isMediaItem(item);
  });

  // For unapprovedMedia, add index only if MediaItem
  const unapprovedWithIndex = unapprovedMediaFromCurrentUser.map(
    (item, index) => {
      if (isMediaItem(item)) {
        return { ...item, index: approvedCount + (index + 1) };
      }
      return item;
    }
  );

  const allItems = [...unapprovedWithIndex, ...approvedSorted];
  // Apply limit if specified
  const displayedItems = limitItems ? allItems.slice(0, limitItems) : allItems;
  const hasMoreItems = limitItems && allItems.length > (limitItems || 0);

  // Load Facebook SDK when Facebook posts are present, then re-parse on
  // every effect run so newly mounted .fb-post divs get rendered. The
  // URL-hash auto-init (#xfbml=1) is unreliable when React re-renders the
  // host divs, so we use the explicit fbAsyncInit pattern instead.
  React.useEffect(() => {
    const facebookCount = allItems.reduce((n, item) => {
      const type = isMediaItem(item)
        ? item.type
        : extractMediaType(item.asset_url ?? "");
      return type === "facebook" ? n + 1 : n;
    }, 0);
    if (facebookCount === 0) return;

    if (window.FB?.XFBML?.parse) {
      const t = window.setTimeout(() => window.FB?.XFBML?.parse?.(), 0);
      return () => window.clearTimeout(t);
    }

    window.fbAsyncInit = function () {
      window.FB?.init({ xfbml: true, version: "v19.0" });
      window.FB?.XFBML?.parse?.();
    };

    const SDK_ID = "facebook-jssdk";
    if (!document.getElementById(SDK_ID)) {
      const script = document.createElement("script");
      script.id = SDK_ID;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      document.body.appendChild(script);
    }
  }, [allItems]);

  // Load Instagram embed script when Instagram posts are present
  React.useEffect(() => {
    const hasInstagramPosts = allItems.some((item) =>
      isMediaItem(item) ?
        item.type === "instagram"
      : extractMediaType(item.asset_url ?? "") === "instagram"
    );
    if (hasInstagramPosts) {
      // Remove any existing Instagram script first
      const existingScript = document.querySelector(
        "script[src*=\"instagram.com/embed.js\"]"
      );
      if (existingScript) {
        existingScript.remove();
      }
      const script = document.createElement("script");
      script.src = "https://www.instagram.com/embed.js";
      script.async = true;
      script.onload = () => {
        setTimeout(() => {
          if (window.instgrm?.Embeds) {
            window.instgrm.Embeds.process();
          }
        }, 100);
      };
      document.body.appendChild(script);
      return () => {
        const scriptToRemove = document.querySelector(
          "script[src*=\"instagram.com/embed.js\"]"
        );
        if (scriptToRemove) {
          scriptToRemove.remove();
        }
      };
    }
  }, [allItems]);

  if (!allItems.length && !(extraItems && extraItems.length > 0)) return null;

  const getColumnsClass = () => {
    const itemCount = displayedItems.length;
    if (useMasonry) {
      if (maxColumns === 1) return "columns-1";
      if (maxColumns === 2) return "columns-1 md:columns-2";
      return "columns-1 md:columns-2 lg:columns-3";
    }
    if (compact) {
      if (itemCount === 1) return "grid grid-cols-1";
      if (itemCount === 2) return "grid grid-cols-1 sm:grid-cols-2";
      if (itemCount === 3)
        return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3";
      if (itemCount === 4)
        return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4";
      return "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";
    }
    // Row-order: CSS Grid fills left-to-right, preserving admin ordering
    if (rowOrder) {
      if (maxColumns === 1 || itemCount === 1) return "grid grid-cols-1 gap-4";
      if (maxColumns === 2) return "grid grid-cols-1 md:grid-cols-2 gap-4";
      return "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4";
    }
    if (maxColumns === 1) return "columns-1";
    if (maxColumns === 2) {
      return itemCount === 1 ? "columns-1" : "columns-1 md:columns-2";
    }
    if (itemCount === 1) return "columns-1";
    if (itemCount === 2) return "columns-1 md:columns-2";
    return "columns-1 md:columns-2 lg:columns-3";
  };

  const handleRemove = (index: number) => {
    if (onRemove) {
      onRemove(index, "media");
    } else if (onDelete) {
      onDelete(index);
    }
  };

  const extractTweetId = (url: string): string | null => {
    try {
      const regex = /status\/(\d+)/;
      const match = url.match(regex);
      return match ? match[1] : null;
    } catch (error) {
      console.error("Error extracting tweet ID:", error);
      return null;
    }
  };

  const renderMediaItem = (item: MediaGridItem, idx: number) => {
    const type =
      isMediaItem(item) ? item.type : extractMediaType(item.asset_url ?? "");
    const url = isMediaItem(item) ? (item.url ?? "") : (item.asset_url ?? "");
    const title = isMediaItem(item) ? item.title : 
                  isNominationMedia(item) ? (item.description ?? undefined) :
                  (isPodcastMoment(item) || isKOLMoment(item)) ? item.why_submitted : undefined;
    const description = isMediaItem(item) ? item.description : undefined;
    const status = (isPodcastMoment(item) || isKOLMoment(item) || isNominationMedia(item)) ? item.status : undefined;
    const index = isMediaItem(item) ? item.index : undefined;

    const editControls = () =>
      renderEditControls(
        idx,
        onMove,
        onDelete,
        handleRemove,
        allItems.length,
        editable
      );
    const editableFields = () =>
      renderEditableFields(title, description, idx, onUpdate);

    const itemOnShare = onShareItem ? () => onShareItem(url, type || "", title) : undefined;

    const commonProps = {
      url,
      title,
      description,
      status,
      index,
      compact,
      contextSlug,
      renderEditControls: editControls,
      item,
      onShare: itemOnShare,
    };
    
    switch (type) {
      case "video":
        return <VideoMediaCard {...commonProps} />;
      case "youtube":
        return (
          <YouTubeMediaCard
            {...commonProps}
            renderEditableFields={editableFields}
            onUpdate={onUpdate}
          />
        );
      case "twitter":
        return (
          <TwitterMediaCard {...commonProps} extractTweetId={extractTweetId} />
        );
      case "tiktok":
        return <TikTokMediaCard {...commonProps} />;
      case "instagram":
        return <InstagramMediaCard {...commonProps} status={status} />;
      case "reddit":
        return <RedditMediaCard {...commonProps} />;
      case "facebook":
        return <FacebookMediaCard {...commonProps} status={status} />;
      default:
        return null;
    }
  };

  return (
    <div className="w-full">
      <div
        className={
          useMasonry ?
            `${getColumnsClass()} ${className}`
          : `${getColumnsClass()} ${compact ? "gap-4" : ""} ${className}`
        }
        style={
          useMasonry ? { columnGap: "1.5rem" }
          : !compact && !rowOrder ?
            { columnGap: "1rem", columnFill: "balance" }
          : undefined
        }
      >
        {displayedItems.map((item, idx) => (
          <div
            key={idx}
            className={
              useMasonry ?
                "break-inside-avoid w-full"
              : "break-inside-avoid mb-6"
            }
            style={useMasonry ? { marginBottom: "1.5rem" } : {}}
          >
            {renderMediaItem(item, idx)}
          </div>
        ))}
        {extraItems?.map((node, idx) => (
          <div
            key={`extra-${idx}`}
            className={
              useMasonry ?
                "break-inside-avoid w-full"
              : "break-inside-avoid mb-6"
            }
            style={useMasonry ? { marginBottom: "1.5rem" } : {}}
          >
            {node}
          </div>
        ))}
      </div>
      {showDiveDeeper && hasMoreItems && (
        <div className="mt-8 mb-10 text-center px-4">
          <Link href={`/context/${contextSlug}/voices`}>
            <Button
              size="lg"
              className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold px-4 md:px-8 py-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-105 w-full md:w-auto"
            >
              <MessageCircle className="mr-2 h-5 w-5 flex-shrink-0" />
              <span className="truncate">
                <span className="hidden sm:inline">
                  Dive deeper into the conversation
                </span>
                <span className="sm:hidden">Dive deeper</span>
              </span>
              <span className="ml-2 text-sm opacity-90 flex-shrink-0">
                ({allItems.length - (limitItems || 0)} more)
              </span>
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
};
