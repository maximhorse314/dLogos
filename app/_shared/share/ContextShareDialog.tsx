"use client";

import { lazy, Suspense, type ReactNode } from "react";
import Image from "next/image";
import { ShareSheet } from "./ShareSheet";
import type { ShareImageRequest } from "@/lib/share-templates/registry";
import { ShareImageSkeleton } from "./ShareImageCarousel";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  contextLabel,
  contextPreviewDescription,
  contextPreviewTitle,
  contextShareTarget,
  contextShareText,
  contextShareUrl,
  type ShareContext,
} from "./shareContext";

/**
 * `V3ShareModal` for the App Router: a page's generic share sheet for a
 * `ShareContext` (a takeaway, a clip, an episode from its own page, a poll…).
 * Same copy, preview and `share_v1:*` target (surface `v3_share_modal`); the
 * link is built from the page's CANONICAL URL (`pageUrl`), never
 * `window.location`.
 */
export function ContextShareDialog({
  context,
  pageUrl,
  podcastSlug,
  previewImageUrl,
  previewNode,
  onClose,
}: {
  context: ShareContext;
  /** The canonical URL of the page the share opened on (no query, no hash). */
  pageUrl: string;
  podcastSlug?: string;
  /** A static card when the context has no drawn one (the show's or episode's artwork). */
  previewImageUrl?: string | null;
  /** Rendered artwork, when the caller has a card of its own (a poll). */
  previewNode?: ReactNode;
  onClose: () => void;
}) {
  const title = contextPreviewTitle(context);
  return (
    <ShareSheet
      label={contextLabel(context)}
      spec={{
        url: contextShareUrl(context, pageUrl),
        text: contextShareText(context),
        title,
        target: contextShareTarget(context, podcastSlug),
        surface: "v3_share_modal",
      }}
      preview={<PreviewImage context={context} podcastSlug={podcastSlug} fallbackImageUrl={previewImageUrl} previewNode={previewNode} />}
      previewTitle={title}
      previewDescription={contextPreviewDescription(context)}
      onClose={onClose}
    />
  );
}

// The stored card is only for a podcast or nominee context, so a poll or takeaway sheet does not load it.
const ShareImagePreview = lazy(() => import("./ShareImagePreview").then((mod) => ({ default: mod.ShareImagePreview })));

/**
 * The page's stored share card for a podcast context, or null. Share images are addressed by
 * slugs only, and a nominee context carries only a handle, so it shows the artwork instead.
 */
function contextCardRequest(context: ShareContext, podcastSlug: string): ShareImageRequest | null {
  return context.type === "podcast" ? { ref: { page: "podcast", ids: { podcast: podcastSlug } }, image: "podcast.default" } : null;
}

/** `V3ShareModal`'s `SharePreviewImage`: the caller's card, the page's stored podcast/guest card, else the artwork. */
function PreviewImage({
  context,
  podcastSlug,
  fallbackImageUrl,
  previewNode,
}: {
  context: ShareContext;
  podcastSlug?: string;
  fallbackImageUrl?: string | null;
  previewNode?: ReactNode;
}) {
  if (previewNode) return <>{previewNode}</>;
  const request = podcastSlug ? contextCardRequest(context, podcastSlug) : null;
  if (request) {
    return (
      <Suspense fallback={<ShareImageSkeleton />}>
        <ShareImagePreview
          request={request}
          downloadName={`dlogos-${podcastSlug}-default.jpg`}
          alt={contextPreviewTitle(context)}
        />
      </Suspense>
    );
  }
  if (fallbackImageUrl) {
    return (
      <Image
        src={imageUrlOr(fallbackImageUrl)}
        alt=""
        fill
        sizes="(min-width: 640px) 560px, 92vw"
        className="object-cover"
      />
    );
  }
  return null;
}
