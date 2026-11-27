"use client";

import React from "react";
import { toast } from "sonner";
import { PodcastGradientBorder } from "@/components/v3";
import { Button } from "@/components/ui/atoms/button/Button";
import { imageUrlOr } from "@/lib/images/renderable";
import { STUDIO_TAB_IDS, STUDIO_TAB_LABELS } from "./types";
import type { StudioPodcast, StudioTabId } from "./types";

interface StudioShellProps {
  podcast: StudioPodcast;
  otherPodcasts: StudioPodcast[];
  activeTab: StudioTabId;
  onTabChange: (t: StudioTabId) => void;
  children: React.ReactNode;
}

/**
 * The studio's chrome: who you are, which show you're managing, and the seven
 * places you can go. The tab strip is the one persistent element, so it sticks.
 */
export function StudioShell({ podcast, otherPodcasts, activeTab, onTabChange, children }: StudioShellProps) {
  const publicUrl = `https://dlogos.xyz/podcasts/${podcast.slug}`;

  const handleSwitch = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value !== podcast.slug) {
      toast("Prototype: one studio per demo", {
        description: "The real studio switches datasets here.",
      });
      e.target.value = podcast.slug;
    }
  };

  return (
    <div>
      {/* Identity band */}
      <div className="border-b border-gray-200 bg-white dark:border-white/10 dark:bg-[#0b0b0f]">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-4 px-4 py-5 sm:px-6">
          <PodcastGradientBorder>
            {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim, matching the other prototypes. */}
            <img
              src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
              alt={podcast.name}
              className="h-[44px] w-[44px] rounded-[8px] object-cover"
            />
          </PodcastGradientBorder>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                title={podcast.name}
                className="font-author truncate text-xl font-semibold tracking-[-0.02em] text-gray-900 dark:text-white"
              >
                {podcast.shortName ?? podcast.name}
              </h1>
              {/* Founding-partner framing leads; the HOST STUDIO kicker is the
                  one that drops on small screens so the pair never crowds. */}
              <span className="font-mono rounded-full border border-[#947845]/40 bg-[#947845]/5 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-[#947845] dark:border-[#FFCC5F]/40 dark:bg-[#FFCC5F]/5 dark:text-[#FFCC5F]">
                Founding partner
              </span>
              <span className="font-mono hidden rounded-full border border-gray-200 px-2 py-0.5 text-[10px] uppercase tracking-[0.2em] text-gray-400 sm:inline dark:border-white/10 dark:text-gray-500">
                Host studio
              </span>
            </div>
            <p className="mt-0.5 truncate text-sm text-gray-500 dark:text-gray-400">{podcast.tagline}</p>
          </div>

          {/* `relative`: contains the .sr-only label, which is
              position:absolute with no offsets (see PageTab.tsx's note). */}
          <div className="relative flex flex-shrink-0 items-center gap-2">
            <label className="sr-only" htmlFor="studio-switcher">
              Switch show
            </label>
            <select
              id="studio-switcher"
              defaultValue={podcast.slug}
              onChange={handleSwitch}
              className="rounded-lg border border-gray-200 bg-transparent px-3 py-2 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-dld-violet/40 dark:border-white/10 dark:text-gray-200"
            >
              <option value={podcast.slug}>{podcast.name}</option>
              {otherPodcasts.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>

            <Button variant="secondary" size="sm" asChild>
              <a href={publicUrl} target="_blank" rel="noopener noreferrer">
                View public page ↗
              </a>
            </Button>
          </div>
        </div>
      </div>

      {/* Tab strip. `top-0` and NOT `md:top-14`: AppShell's <main> is the
          scroll container and its own md:pt-14 has already cleared the fixed
          navbar, so offsetting again double-counts it (team gotcha g58). */}
      <div className="sticky top-0 z-30 border-b border-gray-200 bg-white/90 backdrop-blur dark:border-white/10 dark:bg-[#0b0b0f]/90">
        <div
          className="mx-auto flex max-w-[1200px] gap-1 overflow-x-auto px-4 py-2.5 sm:px-6 [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
          role="tablist"
          aria-label="Host studio sections"
        >
          {STUDIO_TAB_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === activeTab}
              data-studio-tab={id}
              onClick={() => onTabChange(id)}
              className={`flex-shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                id === activeTab
                  ? "bg-dld-violet text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {STUDIO_TAB_LABELS[id]}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">{children}</div>
    </div>
  );
}
