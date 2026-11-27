"use client";

import { MoreVertical, Sparkles, ExternalLink } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getSectionsFor } from "./sections";
import type { PageType } from "./types";

interface SeedingTrackerRowMenuProps {
  pageType: PageType;
  href: string;
}

function buildHref(href: string, seedKey: string): string {
  const sep = href.includes("?") ? "&" : "?";
  return `${href}${sep}admin_seed=${encodeURIComponent(seedKey)}`;
}

// Vertical 3-dot dropdown shown on each Seeding Tracker row. Each menu item
// opens the target page in a new tab with an `admin_seed` query param that
// AdminEditButton (already mounted on those pages) reads to auto-open the
// appropriate seeding modal. Speaker pages don't have an aggregate seed modal,
// so for speakers we only deep-link to the section anchors.
export function SeedingTrackerRowMenu({ pageType, href }: SeedingTrackerRowMenuProps) {
  const sections = getSectionsFor(pageType);
  const supportsAggregateSeed = pageType === "podcast" || pageType === "nomination";

  // Stop click/keypress from bubbling to the surrounding <Link>.
  const stop = (e: React.MouseEvent | React.KeyboardEvent) => e.stopPropagation();

  return (
    <div onClick={stop} onKeyDown={stop}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Admin actions"
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            onClick={(e) => e.preventDefault()}
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56" onClick={stop}>
          <DropdownMenuItem asChild>
            <a href={href} target="_blank" rel="noopener noreferrer" className="cursor-pointer">
              <ExternalLink className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              Open page
            </a>
          </DropdownMenuItem>

          {supportsAggregateSeed && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a
                  href={buildHref(href, "all")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cursor-pointer"
                >
                  <Sparkles className="mr-2 h-3.5 w-3.5 text-purple-500" />
                  Seed entire page
                </a>
              </DropdownMenuItem>
            </>
          )}

          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-[11px] uppercase tracking-wide text-muted-foreground py-1">
            Seed section with AI
          </DropdownMenuLabel>
          {sections.map((s) => (
            <DropdownMenuItem key={s.key} asChild>
              <a
                href={buildHref(href, s.key)}
                target="_blank"
                rel="noopener noreferrer"
                className="cursor-pointer"
              >
                <Sparkles className="mr-2 h-3.5 w-3.5 text-purple-500/70" />
                {s.label}
              </a>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
