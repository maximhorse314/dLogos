"use client";

import React from "react";
import {
  Youtube,
  Headphones,
  Rss,
  Twitter,
  Link2,
  ArrowUpRight,
} from "lucide-react";

interface IconConfig {
  icon: React.ReactNode;
  iconClass: string;
}

/** Social/known platforms get their branded colored icon. Everything else gets a neutral link icon. */
export function getDiveLinkIconConfig(url: string): IconConfig {
  const lower = url.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be"))
    return { icon: <Youtube className="w-5 h-5" />, iconClass: "text-red-500" };
  if (lower.includes("twitter.com") || lower.includes("x.com"))
    return { icon: <Twitter className="w-5 h-5" />, iconClass: "text-sky-500" };
  if (lower.includes("spotify.com"))
    return { icon: <Headphones className="w-5 h-5" />, iconClass: "text-green-500" };
  if (lower.includes("podcasts.apple.com"))
    return { icon: <Headphones className="w-5 h-5" />, iconClass: "text-purple-500" };
  if (lower.includes("substack.com"))
    return { icon: <Rss className="w-5 h-5" />, iconClass: "text-orange-500" };
  return { icon: <Link2 className="w-5 h-5" />, iconClass: "text-gray-400 dark:text-gray-500" };
}

export function getDiveLinkDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export interface DiveDeeperLinkCardProps {
  url: string;
  description?: string | null;
}

export function DiveDeeperLinkCard({ url, description }: DiveDeeperLinkCardProps) {
  const iconConfig = getDiveLinkIconConfig(url);
  const domain = getDiveLinkDomain(url);
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col rounded-xl border border-gray-200 dark:border-dld-white/10 bg-white dark:bg-dld-white/[0.03] dark:backdrop-blur-sm p-4 hover:bg-gray-50 dark:hover:bg-dld-white/[0.06] hover:border-dld-violet/30 hover:shadow-sm dark:hover:shadow-none transition-all duration-200"
    >
      <div className="flex items-top gap-2.5 mb-2.5">
        <span className={`shrink-0 transition-colors duration-200 ${iconConfig.iconClass}`}>
          {iconConfig.icon}
        </span>
        <span className="flex-1 text-base leading-none text-gray-800 dark:text-gray-100 truncate group-hover:text-gray-900 dark:group-hover:text-white transition-colors duration-200">
          {domain}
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
