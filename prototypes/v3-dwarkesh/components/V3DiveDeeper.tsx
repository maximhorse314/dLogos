"use client";

import React from "react";
import {
  BookOpen,
  Youtube,
  Headphones,
  PenLine,
  ExternalLink,
  Rss,
  Twitter,
  BookMarked,
  Link2,
  Pencil,
} from "lucide-react";
import { V3SectionHeader } from "./V3SectionHeader";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

interface DiveLink {
  title: string;
  description: string;
  url: string;
  icon: React.ReactNode;
  tag?: string;
}

function getIconForUrl(url: string): React.ReactNode {
  const lower = url.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return <Youtube className="w-4 h-4" />;
  if (lower.includes("twitter.com") || lower.includes("x.com")) return <Twitter className="w-4 h-4" />;
  if (lower.includes("spotify.com")) return <Headphones className="w-4 h-4" />;
  if (lower.includes("podcasts.apple.com")) return <Headphones className="w-4 h-4" />;
  if (lower.includes("substack.com") || lower.includes("rss")) return <Rss className="w-4 h-4" />;
  if (lower.includes("book") || lower.includes("amazon")) return <BookMarked className="w-4 h-4" />;
  if (lower.includes("essay") || lower.includes("blog") || lower.includes("article")) return <PenLine className="w-4 h-4" />;
  if (lower.includes("archive") || lower.includes("transcript")) return <BookOpen className="w-4 h-4" />;
  return <Link2 className="w-4 h-4" />;
}

interface V3DiveDeeperProps {
  links?: PodcastEmbeddedMedia[];
  podcastName?: string;
  isAdmin?: boolean;
  onEditLinks?: () => void;
}

export function V3DiveDeeper({ links = [], podcastName = "", isAdmin, onEditLinks }: V3DiveDeeperProps) {
  const diveLinks: DiveLink[] = links.length > 0
    ? links.map((link) => ({
        title: link.description || link.asset_url,
        description: link.description || `Visit ${link.asset_url}`,
        url: link.asset_url,
        icon: getIconForUrl(link.asset_url),
      }))
    : [];

  return (
    <V3SectionHeader
      title="Dive Deeper"
      subtitle={`Resources, community, and more from the ${podcastName} universe`}
      rightContent={
        isAdmin && onEditLinks ? (
          <button
            onClick={onEditLinks}
            className="p-1.5 rounded-lg text-gray-400 hover:text-dld-violet hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            title="Edit deep dive links"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        ) : undefined
      }
    >
      {diveLinks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.06] text-center gap-2">
          <Link2 className="w-6 h-6 text-gray-300 dark:text-gray-700" />
          <p className="text-sm text-gray-400 dark:text-gray-600">No links added yet</p>
        </div>
      ) : null}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {diveLinks.map((link, idx) => (
          <a
            key={`${link.url}-${idx}`}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col gap-2.5 rounded-xl border border-gray-200 dark:border-white/[0.06] bg-white dark:bg-dld-white/[0.02] p-4 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="text-gray-500 group-hover:text-dld-violet transition-colors">
                  {link.icon}
                </span>
                <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300 group-hover:text-gray-900 dark:group-hover:text-white transition-colors leading-tight">
                  {link.title}
                </h4>
              </div>
              <ExternalLink className="w-3 h-3 text-gray-400 dark:text-gray-700 group-hover:text-dld-violet/60 transition-colors flex-shrink-0" />
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-600 leading-relaxed line-clamp-2">{link.description}</p>
          </a>
        ))}
      </div>
    </V3SectionHeader>
  );
}
