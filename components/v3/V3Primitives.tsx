"use client";

import React from "react";
import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";

// Two-letter initials helper, mirrored from utils/utils.ts so this primitives
// module stays self-contained. "John Doe" → "JD"; single-word "Lex" → "L";
// blank/whitespace input → "?". Avoids non-null assertions so no transpile
// step can strip them in unexpected ways.
function getAvatarInitials(name: string): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) return "?";
  const words = trimmed.split(/\s+/).filter((w) => w.length > 0);
  if (words.length === 0) return "?";
  const first = words[0].charAt(0);
  if (words.length === 1) return first.toUpperCase();
  const last = words[words.length - 1].charAt(0);
  return (first + last).toUpperCase();
}

// ─── GlassCard ───
// Standard V3 card surface with hover states. Renders a div.
interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
  children: React.ReactNode;
}

export function GlassCard({ hover = true, className = "", children, ...props }: GlassCardProps) {
  return (
    <div
      className={`rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 ${
        hover
          ? "hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300"
          : ""
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

// ─── PodcastGradientBorder ───
// Rank medal: gold, silver and bronze for 1st to 3rd, a plain disc after that, and "New" for a rank-0 row. One
// badge for the podcast leaderboard and the hero podium, so the two never show a rank two different ways.
const RANK_BADGE_SIZE = { sm: "w-5 h-5 text-[10px]", md: "w-6 h-6 text-[11px]", lg: "w-7 h-7 text-xs" } as const;
const RANK_MEDAL: Record<number, string> = {
  1: "bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-gray-900",
  2: "bg-gradient-to-br from-gray-300 via-gray-200 to-gray-400 text-gray-900",
  3: "bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-white",
};

interface RankBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  rank: number;
  size?: keyof typeof RANK_BADGE_SIZE;
}

export function RankBadge({ rank, size = "md", className = "", ...rest }: RankBadgeProps) {
  if (rank === 0) {
    return (
      <span
        className={`inline-flex items-center justify-center px-2 h-6 rounded-full text-[10px] font-bold bg-dld-violet/15 text-dld-violet border border-dld-violet/30 whitespace-nowrap ${className}`}
        {...rest}
      >
        New
      </span>
    );
  }
  const look = RANK_MEDAL[rank] ?? "bg-gray-100 dark:bg-dld-white/5 text-gray-500 border border-gray-200 dark:border-dld-white/10";
  return (
    <span className={`inline-flex items-center justify-center rounded-full font-bold ${RANK_BADGE_SIZE[size]} ${look} ${className}`} {...rest}>
      {rank}
    </span>
  );
}

// Purple gradient ring wrapper for podcast images.
interface PodcastGradientBorderProps {
  children: React.ReactNode;
  className?: string;
}

export function PodcastGradientBorder({ children, className = "" }: PodcastGradientBorderProps) {
  return (
    <div
      className={`rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10 ${className}`}
      style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className="rounded-[10px] p-[3px] bg-white dark:bg-[#0e0b16]">
        {children}
      </div>
    </div>
  );
}

// ─── GoldRingAvatar ───
// Gold gradient ring avatar for nominees/speakers.
interface GoldRingAvatarProps {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const GOLD_SIZES = {
  sm: { outer: "w-8 h-8", text: "text-xs" },
  md: { outer: "w-10 h-10", text: "text-sm" },
  lg: { outer: "w-12 h-12", text: "text-base" },
  xl: { outer: "w-16 h-16", text: "text-lg" },
};

// Pixel dimensions matching the Tailwind size classes above, for next/image's
// required width/height (w-8=32px, w-10=40px, w-12=48px, w-16=64px).
const RING_SIZE_PX: Record<"sm" | "md" | "lg" | "xl", number> = {
  sm: 32,
  md: 40,
  lg: 48,
  xl: 64,
};

export function GoldRingAvatar({ name, imageUrl, size = "md", className = "" }: GoldRingAvatarProps) {
  const s = GOLD_SIZES[size];
  const px = RING_SIZE_PX[size];
  // Track image-load failures so a broken / missing avatar URL falls through
  // to the initials fallback instead of showing the browser's broken-image
  // icon. Keyed by the URL, so a new one is tried again.
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const proxiedUrl = imageUrl ? imageUrlOr(imageUrl, "") : imageUrl;
  const showImage = !!proxiedUrl && failedUrl !== proxiedUrl;
  const initials = getAvatarInitials(name);
  return (
    <div className={`${s.outer} rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0 ${className}`}>
      <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        {showImage && proxiedUrl ? (
          <Image
            src={proxiedUrl}
            alt={name}
            width={px}
            height={px}
            loading="lazy"
            className="w-full h-full rounded-full object-cover"
            onError={() => setFailedUrl(proxiedUrl)}
          />
        ) : (
          <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 flex items-center justify-center">
            <span className={`${s.text} font-bold text-dld-goldInk`}>{initials}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── TealRingAvatar ───
// Teal gradient ring avatar for fans/contributors.
interface TealRingAvatarProps {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const TEAL_SIZES = GOLD_SIZES; // Same sizing

export function TealRingAvatar({ name, imageUrl, size = "md", className = "" }: TealRingAvatarProps) {
  const s = TEAL_SIZES[size];
  const px = RING_SIZE_PX[size];
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const proxiedUrl = imageUrl ? imageUrlOr(imageUrl, "") : imageUrl;
  const showImage = !!proxiedUrl && failedUrl !== proxiedUrl;
  const initials = getAvatarInitials(name);
  return (
    <div className={`${s.outer} rounded-full bg-gradient-to-r from-teal-400 via-cyan-500 to-teal-600 p-[2px] flex-shrink-0 ${className}`}>
      <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        {showImage && proxiedUrl ? (
          <Image
            src={proxiedUrl}
            alt={name}
            width={px}
            height={px}
            loading="lazy"
            className="w-full h-full rounded-full object-cover"
            onError={() => setFailedUrl(proxiedUrl)}
          />
        ) : (
          <div className="w-full h-full rounded-full bg-gradient-to-br from-teal-900/30 to-cyan-800/20 flex items-center justify-center">
            <span className={`${s.text} font-bold text-cyan-400`}>{initials}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── GreenRingAvatar ───
// Green gradient ring avatar for beneficiary organizations — the money
// destination, alongside the gold speaker ring and purple podcast border.
interface GreenRingAvatarProps {
  name: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const GREEN_SIZES = GOLD_SIZES; // Same sizing

export function GreenRingAvatar({ name, imageUrl, size = "md", className = "" }: GreenRingAvatarProps) {
  const s = GREEN_SIZES[size];
  const px = RING_SIZE_PX[size];
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  const proxiedUrl = imageUrl ? imageUrlOr(imageUrl, "") : imageUrl;
  const showImage = !!proxiedUrl && failedUrl !== proxiedUrl;
  const initials = getAvatarInitials(name);
  return (
    <div className={`${s.outer} rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-emerald-600 p-[2px] flex-shrink-0 ${className}`}>
      <div className="w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        {showImage && proxiedUrl ? (
          <Image
            src={proxiedUrl}
            alt={name}
            width={px}
            height={px}
            loading="lazy"
            className="w-full h-full rounded-full object-cover"
            onError={() => setFailedUrl(proxiedUrl)}
          />
        ) : (
          <div className="w-full h-full rounded-full bg-gradient-to-br from-emerald-900/30 to-emerald-800/20 flex items-center justify-center">
            <span className={`${s.text} font-bold text-emerald-300`}>{initials}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── V3SearchInput ───
// Styled search input matching V3 design.
interface V3SearchInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode;
  isLoading?: boolean;
}

export const V3SearchInput = React.forwardRef<HTMLInputElement, V3SearchInputProps>(
  ({ icon, isLoading, className = "", ...props }, ref) => {
    return (
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-600 pointer-events-none">
            {icon}
          </div>
        )}
        <input
          ref={ref}
          className={`w-full h-10 ${icon ? "pl-10" : "pl-4"} pr-10 rounded-lg bg-white dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 text-sm focus:outline-none focus:ring-2 focus:ring-dld-violet/30 transition-colors ${className}`}
          {...props}
        />
        {isLoading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            <svg className="w-4 h-4 animate-spin text-dld-violet" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
          </div>
        )}
      </div>
    );
  }
);
V3SearchInput.displayName = "V3SearchInput";
