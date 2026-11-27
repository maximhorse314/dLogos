import React, { useId, useState } from "react";
import Image from "next/image";
import { cn, getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import { imageUrlOr, unwrapProxiedImage } from "@/lib/images/renderable";

// Generic placeholder paths upstream may pass in instead of `null` — e.g.
// `imageUrlOr()`'s default `/images/podcast_banner.png`, or the PWA
// fallback PNG. Treat any of these as "no image" so we render initials,
// not a stock photo.
const GENERIC_FALLBACK_PATHS = [
  "/images/podcast_banner.png",
  "/images/fallback.png",
];

// Known fallback PNG natural dimensions. The PWA service
// worker may invisibly substitute one of these for the real avatar (returning
// a 200 with the fallback bytes), so `onError` never fires. We catch them via
// `naturalWidth/Height` in `onLoad` instead.
const KNOWN_FALLBACK_DIMENSIONS: ReadonlyArray<readonly [number, number]> = [
  [225, 225], // /images/fallback.png (next-pwa offline fallback)
  [1500, 500], // /images/podcast_banner.png (imageUrlOr default)
];

export const isGenericFallbackUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== "string") return false;
  return GENERIC_FALLBACK_PATHS.some((path) => url.endsWith(path));
};

export const isKnownFallbackDimensions = (w: number, h: number): boolean =>
  KNOWN_FALLBACK_DIMENSIONS.some(([fw, fh]) => fw === w && fh === h);

// A bare filename has no protocol and no leading slash — i.e. legacy
// `profiles.image_url` values like "abc-123.jpg" that point at the Supabase
// `avatars` storage bucket. We need to resolve those to full URLs ourselves
// because `imageUrlOr` would return its fallback for one.
const isBareFilename = (s: string): boolean =>
  !/^([a-z][a-z0-9+.-]*:|\/)/i.test(s);

export interface HexagonVoterAvatarProps {
  /**
   * Image source URL
   */
  src?: string | null;
  /**
   * Alt text for the image
   */
  alt: string;
  /**
   * Fallback initials to display when image fails or is not provided
   */
  initials: string;
  /**
   * Size of the avatar
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /**
   * Ring color. "teal" (default) for regular voters/fans; "gold" for
   * supporters who have boosted.
   */
  /**
   * Which kind of support the ring states. Teal is a vote, gold a pledge, blue a boost —
   * the same pairing the backing-row buttons use, so a fan reads one colour language
   * across the page rather than learning it twice.
   */
  variant?: "teal" | "gold" | "blue";
  /**
   * Additional CSS classes
   */
  className?: string;
  /**
   * Click handler for the avatar
   */
  onClick?: (e: React.MouseEvent) => void;
  /**
   * Whether the avatar is clickable
   */
  clickable?: boolean;
}

const sizeClasses = {
  xs: "w-6 h-6",
  sm: "w-8 h-8",
  md: "w-10 h-10",
  lg: "w-12 h-12",
  xl: "w-16 h-16"
};

const fontSizeClasses = {
  xs: "text-[8px]",
  sm: "text-[10px]",
  md: "text-xs",
  lg: "text-sm",
  xl: "text-base"
};

/**
 * Check if src is a valid image URL (starts with / or http)
 */
export const isValidImageUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== "string") return false;
  return url.startsWith("/") || url.startsWith("http") || url.startsWith("data:");
};

/**
 * Normalize whatever upstream callers pass in so every hexagon fan avatar
 * behaves the same everywhere (sidebar, supporters section, leaderboard,
 * HexagonFanStack…):
 *   1. Bare filenames (legacy `profiles.image_url` like "abc-123.jpg") →
 *      resolved to a Supabase `avatars` storage URL.
 *   2. Twitter `_normal` thumbnails → upgraded to full-res (the `_normal`
 *      versions are tiny and routinely 404 after Twitter rotates URLs).
 *   3. An old proxied URL → unwrapped to its source first; then any https or
 *      same-origin URL as-is (next/image takes every https host).
 *   4. Known generic placeholder paths (PWA fallback, banner PNG) →
 *      treated as no-image so we render initials, never a stock graphic.
 * We override `imageUrlOr`'s default banner-PNG fallback with "" so an
 * unparseable URL falls through to initials instead of a stock photo.
 *
 * Exported because `HexagonFanStack` composes the same visual without
 * nesting this atom, and the two must resolve images identically.
 */
export const resolveHexagonAvatarSrc = (
  src?: string | null
): string | null | undefined => {
  const trimmedSrc = typeof src === "string" ? unwrapProxiedImage(src) : src;
  let normalizedSrc: string | null | undefined = trimmedSrc;
  if (normalizedSrc && isGenericFallbackUrl(normalizedSrc)) {
    normalizedSrc = null;
  } else if (normalizedSrc && isBareFilename(normalizedSrc)) {
    normalizedSrc = getAvatarImageUrl(normalizedSrc);
  }
  const upgradedSrc = normalizedSrc ? getHighResTwitterAvatar(normalizedSrc) : normalizedSrc;
  return upgradedSrc ? imageUrlOr(upgradedSrc, "") : upgradedSrc;
};

/**
 * HexagonVoterAvatar - A hexagon-shaped avatar specifically for voters/fans
 * Features fallback initials when image is unavailable
 */
export const HexagonVoterAvatar: React.FC<HexagonVoterAvatarProps> = ({
  src,
  alt,
  initials,
  size = "md",
  variant = "teal",
  className,
  onClick,
  clickable = false
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  // Unique per instance so the inline SVG gradient can't collide with another
  // avatar's gradient (e.g. a gold booster next to teal voters) — shared ids
  // resolve to the first matching <defs> in the document and bleed colors.
  const gradientId = `hexgrad-${variant}-${useId()}`;
  // Keyed by src — otherwise list virtualization or any prop update reusing
  // this instance keeps showing initials forever.
  const imageError = !!src && failedSrc === src;
  const proxiedSrc = resolveHexagonAvatarSrc(src);
  const showImage =
    isValidImageUrl(proxiedSrc) &&
    !isGenericFallbackUrl(proxiedSrc) &&
    !imageError;

  const handleClick = (e: React.MouseEvent) => {
    if (onClick) {
      onClick(e);
    }
  };

  // The PWA service worker (or upstream code) can return a 200 response that
  // is actually a generic placeholder PNG instead of the user's avatar — so
  // `onError` never fires. Catch this on `onLoad` by checking the loaded
  // image's natural dimensions against our known fallbacks and switch to
  // initials.
  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (isKnownFallbackDimensions(img.naturalWidth, img.naturalHeight)) {
      setFailedSrc(src ?? null);
    }
  };

  // The hexagon.svg uses the same viewBox (0 0 182 200) as the border SVG.
  // By applying the mask to an inset-0 div, both scale identically via `meet`/`contain`
  // and stay perfectly aligned. The border SVG is rendered after so it sits on top.
  const hexagonMaskStyle = {
    WebkitMask: "url('/svgs/hexagon.svg') no-repeat center/contain",
    mask: "url('/svgs/hexagon.svg') no-repeat center/contain",
  };

  return (
    <div
      className={cn(
        "relative inline-block overflow-visible",
        clickable && "cursor-pointer hover:scale-110 transition-transform duration-200",
        sizeClasses[size],
        className
      )}
      onClick={handleClick}
    >
      {/* Content clipped to hex — inset-0 so the mask scales the same as the border SVG.
          pointer-events-none lets events reach the outer container (and any parent Link). */}
      <div className="absolute inset-0 pointer-events-none" style={hexagonMaskStyle}>
        {showImage && proxiedSrc ? (
          <Image
            src={proxiedSrc}
            alt={alt}
            fill
            sizes="64px"
            loading="lazy"
            className="object-cover"
            onError={() => setFailedSrc(src ?? null)}
            onLoad={handleLoad}
          />
        ) : (
          <div
            className={cn(
              "w-full h-full flex items-center justify-center",
              "bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300 font-medium",
              fontSizeClasses[size]
            )}
          >
            {initials}
          </div>
        )}
      </div>

      {/* Border SVG rendered after content so stroke sits on top */}
      <svg
        className="absolute inset-0 pointer-events-none"
        width="100%"
        height="100%"
        style={{ overflow: "visible" }}
        viewBox="0 0 182 200"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            {variant === "gold" ? (
              <>
                <stop offset="0%" stopColor="#FCD34D" />
                <stop offset="50%" stopColor="#FBBF24" />
                <stop offset="100%" stopColor="#F59E0B" />
              </>
            ) : variant === "blue" ? (
              <>
                <stop offset="0%" stopColor="#7DD3FC" />
                <stop offset="50%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0284C7" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#5eead4" />
                <stop offset="50%" stopColor="#14b8a6" />
                <stop offset="100%" stopColor="#0d9488" />
              </>
            )}
          </linearGradient>
        </defs>
        <path
          d="M98 4 L171 46 Q178 50 178 58 L178 142 Q178 150 171 154 L98 196 Q91 200 84 196 L11 154 Q4 150 4 142 L4 58 Q4 50 11 46 L84 4 Q91 0 98 4 Z"
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={variant === "teal" ? "2" : "3"}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
};

export default HexagonVoterAvatar;

