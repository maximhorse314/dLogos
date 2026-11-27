"use client";

import React, { useState } from "react";
import Image from "next/image";
import { cn } from "@/utils/utils";
import { getHighResTwitterAvatar, getAvatarImageUrl } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

// Generic placeholder paths upstream may pass in instead of an empty string —
// e.g. transformToNominationData()'s "/images/fallback.png" fallback. Treat any
// of these as "no image" so we render initials, not a stock graphic.
const GENERIC_FALLBACK_PATHS = ["/images/fallback.png", "/images/podcast_banner.png"];
const isGenericFallbackUrl = (url?: string | null): boolean =>
  !!url && typeof url === "string" && GENERIC_FALLBACK_PATHS.some((p) => url.endsWith(p));

// A bare filename has no protocol and no leading slash — i.e. legacy
// profiles.image_url values like "abc-123.jpg" pointing at the Supabase
// `avatars` bucket. imageUrlOr would return its fallback for these, so
// resolve them to a full URL first.
const isBareFilename = (s: string): boolean => !/^([a-z][a-z0-9+.-]*:|\/)/i.test(s);

const isValidImageUrl = (url?: string | null): boolean =>
  !!url && (url.startsWith("/") || url.startsWith("http") || url.startsWith("data:"));

// Build two-letter initials from a display name (e.g. "Narito Namizato" → "NN").
function getNomineeInitials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

interface NomineeAvatarProps {
  src?: string | null;
  name: string;
  /** Extra classes for the initials fallback (font size mainly). */
  initialsClassName?: string;
  /** Set only for an instance that's actually the page's LCP candidate (the hero block). */
  priority?: boolean;
  /** next/image `sizes`, matching THIS instance's actual rendered box — callers
   * render this avatar at different sizes (160px hero vs 80px episode card), so
   * there's no shared default that's correct for all of them. */
  sizes: string;
}

/**
 * Round nominee avatar that renders the speaker image when one is available and
 * falls back to initials otherwise. Renders through next/<Image fill> so the
 * browser only downloads a size-appropriate variant instead of the raw original;
 * `imageUrlOr` below guarantees the src is always either same-origin or an https
 * host, which next.config's remotePatterns allows, so this is safe for any source
 * (Wikimedia, news sites, arbitrary CDNs included) despite none of those hosts
 * being individually whitelisted. onError → initials covers dead/broken URLs;
 * generic-fallback detection covers the "no image_url" case where upstream
 * substituted a placeholder PNG.
 *
 * Used by both the hero block and the "Case for This Conversation" guest card so
 * the nominee avatar behaves identically across the nomination page.
 */
export function NomineeAvatar({ src, name, initialsClassName, priority = false, sizes }: NomineeAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Keyed by src, so a new nominee is not stuck showing initials.
  const errored = !!src && failedSrc === src;

  const trimmed = typeof src === "string" ? src.trim() : src;
  let normalized: string | null | undefined = trimmed;
  if (normalized && isGenericFallbackUrl(normalized)) {
    normalized = null;
  } else if (normalized && isBareFilename(normalized)) {
    normalized = getAvatarImageUrl(normalized);
  }
  const upgraded = normalized ? getHighResTwitterAvatar(normalized) : normalized;
  // Proxy external URLs (CORS + hosts not whitelisted in next.config); the
  // proxy returns Supabase/trusted CDNs and local paths unchanged. "" fallback
  // so an unparseable URL falls through to initials, not a stock graphic.
  const proxied = upgraded ? imageUrlOr(upgraded, "") : upgraded;
  const showImage = isValidImageUrl(proxied) && !isGenericFallbackUrl(proxied) && !errored;

  if (showImage && proxied) {
    return (
      <div className="relative w-full h-full">
        <Image
          src={proxied}
          alt={name}
          fill
          sizes={sizes}
          priority={priority}
          loading={priority ? undefined : "lazy"}
          className="object-cover rounded-full"
          onError={() => setFailedSrc(src ?? null)}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "w-full h-full rounded-full flex items-center justify-center font-bold bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk",
        initialsClassName,
      )}
    >
      {getNomineeInitials(name)}
    </div>
  );
}

export default NomineeAvatar;
