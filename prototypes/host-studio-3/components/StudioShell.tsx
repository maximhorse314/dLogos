"use client";

import React, { useState } from "react";
import { ChevronsLeft, ChevronsRight, Globe, Mail, Podcast } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/atoms/button/Button";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { X as XMark } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { imageUrlOr } from "@/lib/images/renderable";
import s from "../hostStudio3.module.css";
import { isOverflowTab, OVERFLOW_TAB_IDS, PRIMARY_TAB_IDS } from "./studioLogic";
import { StudioSearch } from "./StudioSearch";
import { STUDIO_TAB_LABELS } from "./types";
import type { SocialLink, StudioPodcast, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";
import { VoiceConsole } from "./VoiceConsole";

interface StudioShellProps {
  /** The whole studio: search and the voice panel read and open across tabs. */
  studio: StudioState;
  podcast: StudioPodcast;
  otherPodcasts: StudioPodcast[];
  /** The show's own links, rendered as icons beside the tagline. */
  socialLinks: SocialLink[];
  activeTab: StudioTabId;
  onTabChange: (t: StudioTabId) => void;
  children: React.ReactNode;
}

/**
 * The show's own accounts, as marks rather than a row of words.
 *
 * The icon ATOMS (X, Instagram, YouTube) paint themselves with a hardcoded
 * gold gradient set as a presentation attribute on the path. A class selector
 * outranks a presentation attribute, so `[&_path]:fill-current` re-inks them
 * from the outside without forking the atom (the same trick the delphi landing
 * uses). Height only, never width: the three atoms have different viewBoxes.
 */
const SOCIAL_MARKS: Record<string, React.ComponentType<{ className?: string }>> = {
  X: XMark,
  Instagram,
  YouTube,
  "Apple Podcasts": Podcast,
  Website: Globe,
};

const HOST_EMAIL = "team@wearelatech.com";

function SocialRow({ links }: { links: SocialLink[] }) {
  const item =
    "flex h-6 w-6 items-center justify-center rounded text-gray-400 transition-colors hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:hover:text-white [&_path]:fill-current";
  return (
    <div data-studio-socials className="flex items-center gap-1">
      {links.map((l) => {
        const Mark = SOCIAL_MARKS[l.platform];
        if (!Mark) return null;
        return (
          <a
            key={l.id}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            title={l.platform}
            aria-label={l.platform}
            data-studio-social={l.platform}
            className={item}
          >
            <Mark className="h-4 w-auto" />
          </a>
        );
      })}
      <a
        href={`mailto:${HOST_EMAIL}`}
        title="Email the show"
        aria-label="Email the show"
        data-studio-social="Email"
        className={item}
      >
        <Mail className="h-4 w-4" />
      </a>
    </div>
  );
}

/**
 * The studio's chrome: who you are, which show you're managing, and the twelve
 * places you can go. The tab strip is the one persistent element, so it sticks.
 *
 * Twelve tabs do not fit a laptop without a horizontal scroll nobody finds, so
 * the strip shows the five daily ones and folds the rest behind one control.
 *
 * v3 wears the mock's chrome: a gradient canvas under two ambient arcs, the
 * show art ringed in gold rather than violet, and an underline tab strip in
 * place of v2's pills. The behaviour is v2's, unchanged.
 */
export function StudioShell({
  studio, podcast, otherPodcasts, socialLinks, activeTab, onTabChange, children,
}: StudioShellProps) {
  const publicUrl = `https://dlogos.xyz/podcasts/${podcast.slug}`;

  // A deep link into a folded tab must not land on a strip that hides where
  // you are. Opening it is the only correct first paint, so the initial state
  // is derived rather than defaulted, and the check below covers later navigation.
  const [expanded, setExpanded] = useState(() => isOverflowTab(activeTab));
  const [expandedFor, setExpandedFor] = useState(activeTab);
  if (expandedFor !== activeTab) {
    setExpandedFor(activeTab);
    if (isOverflowTab(activeTab)) setExpanded(true);
  }

  const shown: StudioTabId[] = expanded ? [...PRIMARY_TAB_IDS, ...OVERFLOW_TAB_IDS] : PRIMARY_TAB_IDS;

  const handleSwitch = (e: React.ChangeEvent<HTMLSelectElement>) => {
    if (e.target.value !== podcast.slug) {
      toast("Prototype: one studio per demo", {
        description: "The real studio switches datasets here.",
      });
      e.target.value = podcast.slug;
    }
  };

  return (
    <div className={`${s.root} font-dm-sans`}>
      {/* The mock's ambient brand arcs. Decorative only. */}
      <div className="hs3-arcs" aria-hidden="true">
        <i className="hs3-a1" />
        <i className="hs3-a2" />
      </div>

      {/* Identity band */}
      <div className="hs3-above border-b border-gray-200 dark:border-white/10">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-4 px-4 py-6 sm:px-6">
          {/* v3 rings the art in GOLD, not the app's violet border: gold is the
              studio's own mark in the mock, violet stays the platform's. */}
          <div className="hs3-showart flex h-[60px] w-[60px] flex-shrink-0 items-center justify-center rounded-[16px]">
            {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim, matching the other prototypes. */}
            <img
              src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
              alt={podcast.name}
              className="h-[60px] w-[60px] rounded-[16px] object-cover"
            />
          </div>

          {/* `basis-[min(100%,320px)]`: at the mock's display size the name
              needs real room, and a bare `flex-1 min-w-0` lets the controls —
              which do not shrink — crush it to two letters. A basis floor
              wraps the controls to their own line instead. */}
          <div className="min-w-0 flex-1 basis-[min(100%,320px)]">
            <div className="flex flex-wrap items-center gap-2">
              <h1
                title={podcast.name}
                className="font-author hs3-h-page min-w-0 truncate text-gray-900 dark:text-white"
              >
                {podcast.shortName ?? podcast.name}
              </h1>
              {/* Founding-partner framing leads; the HOST STUDIO kicker is the
                  one that drops on small screens so the pair never crowds. */}
              <span className="font-mono hs3-chip hs3-chip-gold">Founding partner</span>
              <span className="font-mono hs3-chip hs3-chip-line hidden sm:inline">Host studio</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="truncate text-sm text-gray-500 dark:text-gray-400">{podcast.tagline}</p>
              <SocialRow links={socialLinks} />
            </div>
          </div>

          {/* `relative`: contains the .sr-only labels, which are
              position:absolute with no offsets (see PageTab.tsx's note). */}
          <div className="relative flex w-full flex-shrink-0 flex-wrap items-center gap-2 sm:w-auto">
            <StudioSearch studio={studio} onNavigate={onTabChange} />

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
      <div className="hs3-topbar hs3-above sticky top-0 z-30">
        <div
          className="mx-auto flex max-w-[1200px] gap-0.5 overflow-x-auto px-4 sm:px-6 [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
          role="tablist"
          aria-label="Host studio sections"
        >
          {shown.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === activeTab}
              data-studio-tab={id}
              onClick={() => onTabChange(id)}
              className={`hs3-tab flex-shrink-0 px-3 pb-3 pt-3.5 ${
                id === activeTab ? "hs3-tab-on" : ""
              }`}
            >
              {STUDIO_TAB_LABELS[id]}
            </button>
          ))}

          <button
            type="button"
            aria-expanded={expanded}
            aria-label={expanded ? "Fold the rest of the sections away" : "Show the rest of the sections"}
            title={expanded ? "Fold away" : `${OVERFLOW_TAB_IDS.length} more sections`}
            data-tab-expand
            data-tab-expanded={expanded ? "true" : "false"}
            onClick={() => setExpanded((v) => !v)}
            className="hs3-tab ml-0.5 flex flex-shrink-0 items-center gap-1 px-2.5 pb-3 pt-3.5"
          >
            {expanded ? (
              <ChevronsLeft className="h-4 w-4" />
            ) : (
              <>
                <ChevronsRight className="h-4 w-4" />
                <span className="tabular-nums">{OVERFLOW_TAB_IDS.length}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="hs3-above mx-auto max-w-[1200px] px-4 py-10 sm:px-6">{children}</div>

      {/* Studio-level, not tab-level: the question a host asks out loud is
          rarely about the screen they happen to be on. */}
      <VoiceConsole studio={studio} onNavigate={onTabChange} />
    </div>
  );
}
