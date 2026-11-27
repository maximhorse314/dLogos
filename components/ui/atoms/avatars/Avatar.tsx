import React, { useState } from "react";
import Image from "next/image";
import { cn, initialsFromName } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

export interface AvatarProps {
  /**
   * Image source URL
   */
  src?: string;
  /**
   * Alt text for the image
   */
  alt: string;
  /**
   * Optional name for the avatar
   */
  name?: string;
  /**
   * Fallback text to show when image fails to load (typically initials)
   */
  fallback?: string;
  /**
   * Size of the avatar - supports predefined sizes (xs, sm, md, lg, xl) or custom Tailwind classes (e.g., "size-[80px]", "w-20 h-20")
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl" | string;
  /**
   * Shape variant
   */
  variant?: "circle" | "rounded" | "hexagon";
  /**
   * Additional CSS classes
   */
  className?: string;
  /**
   * Click handler for the avatar
   */
  onClick?: () => void;
  /**
   * Whether the avatar is clickable
   */
  clickable?: boolean;
  /**
   * Whether this avatar represents a speaker/nominee (adds gold ring)
   */
  isSpeaker?: boolean;
}

const sizeClasses: Record<string, string> = {
  xs: "size-6",
  sm: "size-8", 
  md: "size-10",
  lg: "size-12",
  xl: "size-16"
};

const sizeToImageSizes: Record<string, string> = {
  xs: "(max-width: 768px) 32px, 32px",
  sm: "(max-width: 768px) 40px, 40px",
  md: "(max-width: 768px) 48px, (max-width: 1200px) 48px, 56px",
  lg: "(max-width: 768px) 64px, (max-width: 1200px) 64px, 72px",
  xl: "(max-width: 768px) 128px, (max-width: 1200px) 128px, 200px"
};

/**
 * Check if a size is a predefined token
 */
const isSizeToken = (size: string): size is keyof typeof sizeClasses => {
  return size in sizeClasses;
};

/**
 * Get size class - supports both tokens and custom arbitrary values
 */
const getSizeClass = (size: string): string => {
  if (isSizeToken(size)) {
    return sizeClasses[size];
  }
  // Custom size - return as-is (should be a valid Tailwind class like "size-[80px]" or "w-20 h-20")
  return size;
};

/**
 * Get numeric size value from custom size string for Image sizes prop
 */
export const getNumericSize = (size: string): number | null => {
  if (isSizeToken(size)) {
    // Map predefined sizes to numeric values
    const tokenMap: Record<string, number> = {
      xs: 24,
      sm: 32,
      md: 40,
      lg: 48,
      xl: 64,
    };
    return tokenMap[size] || null;
  }
  
  const sizeStr = String(size);
  let max = 0;
  let m: RegExpExecArray | null;

  // Arbitrary px form: `size-[80px]`, `w-[80px]`, `h-[80px]`.
  const pxRe = /(?:size|w|h)-\[(\d+)px\]/g;
  while ((m = pxRe.exec(sizeStr)) !== null) {
    max = Math.max(max, parseInt(m[1], 10));
  }

  // Spacing-scale utilities (1 = 4px): `size-36`, `w-20`, `h-20`, including
  // responsive prefixes like `sm:size-44`. Take the largest so high-DPR and
  // large-breakpoint renders aren't served an under-sized image.
  const scaleRe = /(?:size|w|h)-(\d+)\b/g;
  while ((m = scaleRe.exec(sizeStr)) !== null) {
    max = Math.max(max, parseInt(m[1], 10) * 4);
  }

  return max > 0 ? max : null;
};

/**
 * Generate sizes string for Next.js Image component
 */
export const getImageSizes = (size: string): string => {
  if (isSizeToken(size)) {
    return sizeToImageSizes[size];
  }
  
  const numericSize = getNumericSize(size);
  if (numericSize) {
    return `(max-width: 768px) ${numericSize}px, (max-width: 1200px) ${numericSize}px, ${numericSize}px`;
  }
  
  // Fallback to md size if can't determine
  return sizeToImageSizes.md;
};

const variantClasses = {
  circle: "rounded-full",
  rounded: "rounded-lg",
  hexagon: "rounded-lg" // Will use inline style for mask
};

// Font size mapping for fallback text based on avatar size
const fallbackFontSizes: Record<string, string> = {
  xs: "text-[10px]",
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base",
  xl: "text-xl"
};

/**
 * Check if src is a valid image URL (starts with / or http)
 */
const isValidImageUrl = (url?: string): boolean => {
  if (!url || typeof url !== "string") return false;
  return url.startsWith("/") || url.startsWith("http") || url.startsWith("data:");
};

export const Avatar: React.FC<AvatarProps> = ({
  src,
  alt,
  name,
  fallback,
  size = "md",
  variant = "circle",
  className,
  onClick,
  clickable = false,
  isSpeaker = false
}) => {
  const [imageError, setImageError] = useState(false);

  const handleClick = () => {
    if (onClick) {
      onClick();
    }
  };

  const isHexagon = variant === "hexagon";
  const imageContainerStyle = isHexagon ? {
    WebkitMask: "url('/svgs/hexagon.svg') no-repeat center/contain",
    mask: "url('/svgs/hexagon.svg') no-repeat center/contain"
  } : undefined;

  const sizeClass = getSizeClass(size);
  const imageSizes = getImageSizes(size);

  // Proxy external image URLs to avoid CORS and hostname configuration issues
  const proxiedSrc = src ? imageUrlOr(src) : src;

  // Determine if we should show fallback - also check for valid URL format
  const showFallback = !proxiedSrc || imageError || !isValidImageUrl(proxiedSrc);

  // Get fallback text (use provided fallback, or two-letter initials of name/alt —
  // matches the canonical GoldRingAvatar/NomineeAvatar initials style app-wide)
  const fallbackText = fallback || initialsFromName(name || alt);

  // Get font size for fallback
  const fallbackFontSize = isSizeToken(size) ? fallbackFontSizes[size] : "text-sm";

  // Speaker gold ring wrapper
  if (isSpeaker && variant === "circle") {
    return (
      <div
        className={cn(
          "relative inline-block rounded-full",
          clickable && "cursor-pointer hover:scale-105 transition-transform duration-200",
          sizeClass,
          className
        )}
        onClick={handleClick}
      >
        {/* Gold Ring */}
        <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
          <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
            {showFallback ? (
              <div
                className={cn(
                  "w-full h-full flex items-center justify-center rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk font-bold",
                  fallbackFontSize
                )}
              >
                {fallbackText}
              </div>
            ) : (
              <div className="relative w-full h-full rounded-full overflow-hidden">
                <Image
                  src={proxiedSrc!}
                  alt={alt}
                  fill
                  className="object-cover rounded-full"
                  sizes={imageSizes}
                  onError={() => setImageError(true)}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative inline-block",
        !isHexagon && "ring-2 ring-white",
        isHexagon && "overflow-visible",
        clickable && "cursor-pointer hover:scale-110 transition-transform duration-200",
        sizeClass,
        !isHexagon && variantClasses[variant],
        className
      )}
      onClick={handleClick}
    >
      {/* SVG border overlay - only for hexagon */}
      {isHexagon && (
        <svg
          className="absolute inset-0 pointer-events-none"
          width="100%"
          height="100%"
          style={{ overflow: "visible" }}
          viewBox="0 0 182 200"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id="hex-avatar-teal-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#5eead4" />
              <stop offset="50%" stopColor="#14b8a6" />
              <stop offset="100%" stopColor="#0d9488" />
            </linearGradient>
          </defs>
          <path
            d="M98 4 L171 46 Q178 50 178 58 L178 142 Q178 150 171 154 L98 196 Q91 200 84 196 L11 154 Q4 150 4 142 L4 58 Q4 50 11 46 L84 4 Q91 0 98 4 Z"
            fill="none"
            stroke="url(#hex-avatar-teal-grad)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      <div
        className={cn("relative w-full h-full")}
        style={imageContainerStyle}
      >
        {showFallback ? (
          <div
            className={cn(
              "w-full h-full flex items-center justify-center bg-teal-100 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 font-medium",
              fallbackFontSize,
              !isHexagon && variantClasses[variant]
            )}
          >
            {fallbackText}
          </div>
        ) : (
          <Image
            src={proxiedSrc}
            alt={alt}
            fill
            className={cn(
              "object-cover",
              !isHexagon && variantClasses[variant]
            )}
            sizes={imageSizes}
            onError={() => setImageError(true)}
          />
        )}
      </div>
    </div>
  );
};

export default Avatar;
