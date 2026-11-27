"use client";

import React, { useState } from "react";
import { ArrowUpRight, Globe, Mail, Podcast, UserPlus } from "lucide-react";
import { V3ResponsiveModal } from "@/components/v3";
import { Instagram } from "@/components/ui/atoms/icons/components/Instagram";
import { X as XMark } from "@/components/ui/atoms/icons/components/X";
import { YouTube } from "@/components/ui/atoms/icons/components/YouTube";
import { imageUrlOr } from "@/lib/images/renderable";
import s from "../hostStudio4.module.css";
import { publicPageUrl, studioTabBadges } from "./studioLogic";
import { TeamCard } from "./TeamCard";
import { STUDIO_TAB_IDS, STUDIO_TAB_LABELS } from "./types";
import type { SocialLink, StudioPodcast, StudioTabId } from "./types";
import type { StudioState } from "./useStudio";
import { VoiceConsole } from "./VoiceConsole";

interface StudioShellProps {
  /** The whole studio: the voice panel and the invite modal read across tabs. */
  studio: StudioState;
  podcast: StudioPodcast;
  /** The show's own links, rendered as marks on their own line. */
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

/**
 * The masthead's brand swoops — THE dLOGOS MARK ITSELF, drawn as a wireframe
 * and cropped to its top band, no asset files (the same call explore-delphi's
 * ArcPattern made). Hairline strokes tinted per theme via the --hs4-swoop-*
 * vars; everything fades toward the band's floor with a userSpaceOnUse
 * gradient so the crest carries the light the way the reference tiles do.
 *
 * WHY IT IS A WIREFRAME, not a filled crop: the mark is a solid ring with a
 * solid "d" inside it. At letterhead scale a filled crop is a black slab
 * across the band. Drawing the mark's EDGES instead keeps the hairline
 * language the band already speaks, and the two arcs are then not decorative
 * domes — they are the ring's outer and inner edges, with the two verticals
 * the "d" stem's edges. The stem lines start ON the inner arc because that is
 * where they disappear in the filled mark (stem and ring are both white and
 * merge), so the crop reads as the logo continuing below the band.
 *
 * EVERY RATIO IS MEASURED FROM public/images/dLogos_gold.svg, not eyeballed —
 * centre (89.4179, 89.6083), ring outer r 47.8237, ring inner r 39.7257, stem
 * x 97.0861..106.43:
 *   inner/outer radius   0.8307
 *   stem left edge       0.1604 r right of centre
 *   stem right edge      0.3557 r right of centre
 * Laid out here at r = 268 on a shared centre 286 below the band's floor, so
 * the visible arc keeps the ~4:1 width-to-rise the reference crop has.
 *
 * The gradient id is a FIXED string: this renders exactly once per page, and
 * a generated id would split SSR from client (the DoubleRightArrow hydration
 * trap, g19).
 */
function BandSwoops() {
  return (
    <div className="hs4-swoops" aria-hidden="true">
      <svg className="hs4-swoop-domes" viewBox="0 0 760 130" fill="none">
        <defs>
          <linearGradient id="hs4DomeFade" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="132">
            <stop offset="0" stopColor="var(--hs4-swoop-hi)" />
            <stop offset="1" stopColor="var(--hs4-swoop-lo)" />
          </linearGradient>
        </defs>
        {/* the ring: outer edge, then inner edge at 0.8307r */}
        <circle cx="380" cy="286" r="268" stroke="url(#hs4DomeFade)" strokeWidth="1" />
        <circle cx="380" cy="286" r="222.7" stroke="url(#hs4DomeFade)" strokeWidth="1" strokeOpacity="0.75" />
        {/* the "d" stem, both edges, each dropping from the inner arc through
            the band's floor. y starts are the inner circle solved at those x
            (67.5 and 84.8) so neither line floats off the ring. */}
        <line
          x1="423"
          y1="67.5"
          x2="423"
          y2="132"
          stroke="url(#hs4DomeFade)"
          strokeWidth="1"
        />
        <line
          x1="475.3"
          y1="84.8"
          x2="475.3"
          y2="132"
          stroke="url(#hs4DomeFade)"
          strokeWidth="1"
          strokeOpacity="0.75"
        />
      </svg>
    </div>
  );
}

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
 * The studio's chrome: whose show this is, and the places you can go. The
 * tab strip is the one persistent element, so it sticks. Every shipped tab
 * (STUDIO_TAB_IDS) renders directly — no fold, no expander; a tab picks up
 * a badge from studioTabBadges when something on it is waiting.
 *
 * The band carries the mock's look — gradient canvas under two ambient arcs,
 * show art ringed in gold rather than violet, an underline tab strip.
 *
 * v4 stripped the band back to identity and two actions. The studio-wide
 * search and the show switcher are gone from here (StudioSearch.tsx is left in
 * place, unrendered, so restoring it is a one-line change); the "Host studio"
 * kicker is gone; the name and art are larger and the show's own accounts sit
 * on their own line under the tagline.
 */
export function StudioShell({
  studio, podcast, socialLinks, activeTab, onTabChange, children,
}: StudioShellProps) {
  const publicUrl = publicPageUrl(podcast.slug);
  const badges = studioTabBadges(studio, studio.completedAttentionIds);

  const [inviteOpen, setInviteOpen] = useState(false);

  return (
    <div className={`${s.root} font-dm-sans`}>
      {/* Identity band. `items-start` so the actions sit at the TOP right of
          the band rather than centring against a three-line identity block.

          The brand swoops live HERE and nowhere else. Spanning the whole page
          they crossed every panel and read as a rendering artefact; contained
          to the masthead they read as letterhead. */}
      <div className="hs4-band hs4-above border-b border-gray-200 dark:border-white/10">
        <BandSwoops />

        <div className="hs4-above mx-auto flex max-w-[1200px] flex-wrap items-start gap-5 px-4 py-7 sm:px-6">
          {/* Violet gradient border directly against the artwork — no paper
              spacer (Ankit's call: purple outline, no white space). */}
          <div className="hs4-showart h-[76px] w-[76px] flex-shrink-0 rounded-[18px]">
            <div className="hs4-showart-inner">
              {/* eslint-disable-next-line @next/next/no-img-element -- prototype: raw <img> keeps the proxied URL verbatim, matching the other prototypes. */}
              <img
                src={imageUrlOr(podcast.imageUrl ?? undefined, "")}
                alt={podcast.name}
                className="h-full w-full rounded-[15px] object-cover"
              />
            </div>
          </div>

          {/* `basis-[min(100%,320px)]`: at this display size the name needs
              real room, and a bare `flex-1 min-w-0` lets the actions — which
              do not shrink — crush it to two letters. A basis floor wraps the
              actions to their own line instead. */}
          <div className="min-w-0 flex-1 basis-[min(100%,320px)]">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1
                title={podcast.name}
                className="font-author hs4-h-page min-w-0 truncate text-gray-900 dark:text-white"
              >
                {podcast.shortName ?? podcast.name}
              </h1>
              <span className="font-mono hs4-chip hs4-chip-gold">Founding partner</span>
            </div>
            <p className="mt-1 truncate text-sm text-gray-500 dark:text-gray-400">{podcast.tagline}</p>
            {/* The show's own accounts get their own line: inline beside the
                tagline they read as punctuation on it. */}
            <div className="mt-2.5">
              <SocialRow links={socialLinks} />
            </div>
          </div>

          {/* Chrome, not calls to action — see the .hs4-btn note in the CSS for
              why these are not the app's violet secondary Button. */}
          <div className="flex flex-shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              data-invite-open
              onClick={() => setInviteOpen(true)}
              className="hs4-btn hs4-btn-quiet"
            >
              <UserPlus aria-hidden className="h-3.5 w-3.5" />
              Invite team
            </button>
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-view-public
              className="hs4-btn hs4-btn-quiet"
            >
              View public page
              <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Invite: the SAME TeamCard the Settings tab renders, in its chromeless
          variant. One component over one piece of state, so someone invited
          from here is already on the roster in Settings. */}
      <V3ResponsiveModal
        isOpen={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Your team"
        maxWidth="max-w-lg"
      >
        <div data-invite-modal className="px-6 pb-8">
          <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            Producers run this day to day. Give them their own login rather than sharing yours, and only the
            areas they work in.
          </p>
          <div className="mt-4">
            <TeamCard studio={studio} bare />
          </div>
        </div>
      </V3ResponsiveModal>

      {/* Tab strip. `top-0` and NOT `md:top-14`: AppShell's <main> is the
          scroll container and its own md:pt-14 has already cleared the fixed
          navbar, so offsetting again double-counts it (team gotcha g58).

          NO `hs4-above` here, deliberately. That class sets `position:
          relative` at specificity (0,2,0) and beat Tailwind's `.sticky`
          (0,1,0), so the strip silently scrolled away. It is also redundant:
          `z-30` on a positioned element already clears the ambient arcs,
          which sit at z-index 0. */}
      <div className="hs4-topbar sticky top-0 z-30">
        <div
          className="mx-auto flex max-w-[1200px] gap-0.5 overflow-x-auto px-4 sm:px-6 [&::-webkit-scrollbar]:hidden"
          style={{ scrollbarWidth: "none", msOverflowStyle: "none" } as React.CSSProperties}
          role="tablist"
          aria-label="Host studio sections"
        >
          {STUDIO_TAB_IDS.map((id) => {
            const count = badges[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === activeTab}
                data-studio-tab={id}
                onClick={() => onTabChange(id)}
                className={`hs4-tab flex-shrink-0 px-3 pb-3 pt-3.5 ${
                  id === activeTab ? "hs4-tab-on" : ""
                }`}
              >
                {STUDIO_TAB_LABELS[id]}
                {/* Only tabs with something outstanding get a badge — see
                    studioTabBadges (studioLogic.ts): a zero badge would read
                    as a claim, not an absence. */}
                {count !== undefined && (
                  <span
                    data-tab-badge={id}
                    className="font-mono ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-dld-violet/15 px-1 text-[11px] font-bold tabular-nums text-dld-violet dark:bg-dld-violet/25 dark:text-violet-300"
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="hs4-above mx-auto max-w-[1200px] px-4 py-10 sm:px-6">{children}</div>

      {/* Studio-level, not tab-level: the question a host asks out loud is
          rarely about the screen they happen to be on. */}
      <VoiceConsole studio={studio} onNavigate={onTabChange} />
    </div>
  );
}
