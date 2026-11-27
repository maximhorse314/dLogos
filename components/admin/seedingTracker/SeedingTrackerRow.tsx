"use client";

import Link from "next/link";
import { Podcast, Users, User, Share2 } from "lucide-react";
import { SectionDots } from "./SectionDots";
import { SeedingTrackerRowMenu } from "./SeedingTrackerRowMenu";
import type { SeedingOverviewRow } from "./types";
import type { SocialFeedTarget } from "@/components/admin/socialFeed/SocialFeedModal";

function formatRelative(iso: string | null): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  const now = Date.now();
  const diffSec = Math.floor((now - then) / 1000);
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `${diffH}h ago`;
  const diffD = Math.floor(diffH / 24);
  if (diffD < 30) return `${diffD}d ago`;
  const diffMo = Math.floor(diffD / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

const TYPE_META: Record<
  SeedingOverviewRow["page_type"],
  { label: string; color: string; Icon: typeof Podcast }
> = {
  podcast:    { label: "Podcast",    color: "text-blue-500 dark:text-blue-400",     Icon: Podcast },
  nomination: { label: "Nomination", color: "text-purple-500 dark:text-purple-400", Icon: Users },
  speaker:    { label: "Speaker",    color: "text-teal-500 dark:text-teal-400",     Icon: User },
};

function parseNominationHref(href: string): { podcastSlug: string; xHandle: string } | null {
  const m = href.match(/^\/podcasts\/([^/]+)\/guests\/([^/?#]+)/);
  return m ? { podcastSlug: m[1], xHandle: decodeURIComponent(m[2]) } : null;
}

export function SeedingTrackerRow({
  row,
  onOpenSocialFeed,
}: {
  row: SeedingOverviewRow;
  onOpenSocialFeed?: (target: SocialFeedTarget) => void;
}) {
  const meta = TYPE_META[row.page_type];
  const Icon = meta.Icon;

  return (
    <div className="relative group hover:bg-accent/50 transition-colors border-b border-border last:border-b-0">
      <Link
        href={row.href}
        className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,2fr)_190px_90px] items-center gap-3 px-4 py-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          {row.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={row.image_url}
              alt=""
              className={
                row.page_type === "speaker"
                  ? "h-9 w-9 rounded-full object-cover flex-shrink-0"
                  : "h-9 w-9 rounded-md object-cover flex-shrink-0"
              }
            />
          ) : (
            <div className="h-9 w-9 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
              <Icon className="h-4 w-4 text-muted-foreground" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">{row.name}</div>
            {row.subtitle && (
              <div className="text-xs text-muted-foreground truncate">{row.subtitle}</div>
            )}
          </div>
        </div>

        <div className={`flex items-center gap-1.5 text-xs font-medium ${meta.color}`}>
          <Icon className="h-3.5 w-3.5" />
          <span>{meta.label}</span>
          {row.page_type === "podcast" && row.nominations_count != null && (
            <span className="text-muted-foreground font-normal">
              · {row.nominations_count} noms
            </span>
          )}
        </div>

        <SectionDots pageType={row.page_type} flags={row.section_flags} />

        {/* Spacer for the menu column — the menu itself is absolutely
            positioned so its dropdown trigger isn't swallowed by <Link>. */}
        <div aria-hidden />

        <div className="text-right text-xs text-muted-foreground">
          {formatRelative(row.last_seeded_at)}
        </div>
      </Link>

      <div className="absolute top-1/2 -translate-y-1/2 right-[118px] z-10 flex items-center gap-1.5">
        {row.page_type === "nomination" && onOpenSocialFeed && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const parsed = parseNominationHref(row.href);
              if (parsed) onOpenSocialFeed({ ...parsed, campaignName: row.name });
            }}
            className="inline-flex items-center gap-1 rounded-md bg-purple-600 hover:bg-purple-500 text-white text-xs font-medium px-2.5 py-1.5 whitespace-nowrap"
          >
            <Share2 className="h-3.5 w-3.5" /> Create content
          </button>
        )}
        <SeedingTrackerRowMenu pageType={row.page_type} href={row.href} />
      </div>
    </div>
  );
}
