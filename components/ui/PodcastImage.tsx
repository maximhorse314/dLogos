import Image from "next/image";
import { useState } from "react";

interface PodcastImageProps {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  fallbackSrc?: string;
  loading?: "lazy" | "eager";
  sizes?: string;
  priority?: boolean;
}

// next.config.js images.remotePatterns is `{ protocol: 'https', hostname: '**' }`,
// so every podcast CDN host — there's no bounded list across 2.8M podcasts — goes
// through next/image's optimizer (resized, reencoded, capped by deviceSizes/
// imageSizes/qualities) instead of the per-domain-allowlist raw <img> fallback
// this component used to fall back to for any host not on that list.
export function PodcastImage({
  src,
  alt,
  width = 400,
  height = 400,
  className = "",
  fallbackSrc = "/images/podcast_banner.png",
  loading,
  sizes,
  priority,
}: PodcastImageProps) {
  const [imageError, setImageError] = useState(false);

  return (
    <Image
      src={imageError || !src ? fallbackSrc : src}
      alt={alt}
      width={width}
      height={height}
      className={className}
      onError={() => setImageError(true)}
      loading={priority ? undefined : loading}
      priority={priority}
      sizes={sizes}
      style={{ objectFit: "cover" }}
    />
  );
}
