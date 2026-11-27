"use client";

import React from "react";
import { Link2, Pencil } from "lucide-react";
import { V3SectionHeader } from "./V3SectionHeader";
import { DiveDeeperLinkCard } from "./DiveDeeperLinkCard";
import { AdminHiddenSectionNotice } from "@/components/admin/AdminHiddenSectionNotice";
import type { PodcastEmbeddedMedia } from "@/interfaces/podcast";

interface V3DiveDeeperProps {
  links?: PodcastEmbeddedMedia[];
  podcastName?: string;
  isAdmin?: boolean;
  onEditLinks?: () => void;
  titleOverride?: string;
  subtitleOverride?: string | null;
}

export function V3DiveDeeper({ links = [], podcastName = "", isAdmin, onEditLinks, titleOverride, subtitleOverride }: V3DiveDeeperProps) {
  // Nothing to show and no admin controls to add it — hide entirely rather
  // than showing an empty header + "no links" box to every visitor.
  if (links.length === 0 && !isAdmin) return null;

  return (
    <V3SectionHeader
      title={titleOverride ?? "Dive Deeper"}
      subtitle={subtitleOverride ?? `Resources, community, and more from the ${podcastName} universe`}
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
      {links.length === 0 ? (
        <div className="space-y-3">
          <AdminHiddenSectionNotice label="links" />
          <div className="flex flex-col items-center justify-center py-12 rounded-xl border border-dashed border-gray-200 dark:border-white/[0.06] text-center gap-2">
            <span className="inline-flex p-2.5 rounded-lg bg-gray-100 dark:bg-white/[0.04]">
              <Link2 className="w-5 h-5 text-gray-400 dark:text-gray-600" />
            </span>
            <p className="text-sm text-gray-400 dark:text-gray-600">No links added yet</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {links.map((link, idx) => (
            <DiveDeeperLinkCard
              key={`${link.asset_url}-${idx}`}
              url={link.asset_url}
              description={link.description ?? undefined}
            />
          ))}
        </div>
      )}
    </V3SectionHeader>
  );
}
