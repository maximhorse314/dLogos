"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Lightbulb, HelpCircle, ChevronUp, Pencil, Check, X, Loader2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import type { NominationData, RotatingTopic } from "./nom-types";
import { HostsAvatarStack } from "./HostsAvatarStack";
import { formatNumber } from "@/utils/utils";
import { NomineeAvatar } from "./NomineeAvatar";
import { toast } from "sonner";
import { getFEAccessToken } from "@/utils/auth";
import {
  useNominationCustomShareTemplates,
  type CustomShareTemplateRow,
} from "@/hooks/useNominationCustomShareTemplates";
import { selectCarouselTemplates } from "@/lib/share-templates/heroCarousel";
import { HeroShareCarousel } from "./HeroShareCarousel";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";

interface HeroSectionProps {
  nominationData: NominationData;
  customTitle?: string | null;
  rotatingTopics: RotatingTopic[];
  rotatingTopicIndex: number;
  onScrollToShape?: () => void;
  onUpvote?: (id: string, type: "statement" | "question") => void;
  isAdmin?: boolean;
  podcastId?: string;
  xHandle?: string | null;
  /** The nominee's slug — the cache identity for SSR-seeded entries, which
   *  is NOT the same value as the display handle above. */
  nomineeKey?: string | null;
  onCustomTitleSaved?: (title: string | null) => void;
  showSpeakerOverlay?: boolean;
  hostProfiles?: Array<{ handle: string; name: string; image_url?: string | null } | null>;
  onAddHostsClick?: () => void;
  /** Viewer's invite code when they've already voted; threads ?ref= into carousel copies. */
  viewerRefCode?: string | null;
  /** SSR-resolved hero-carousel rows — see useNominationCustomShareTemplates. */
}

export const HeroSection = React.forwardRef<HTMLElement, HeroSectionProps>(
  function HeroSection({ nominationData, customTitle, rotatingTopics, rotatingTopicIndex, onScrollToShape, onUpvote, isAdmin, podcastId, xHandle, nomineeKey, onCustomTitleSaved, showSpeakerOverlay = true, hostProfiles, onAddHostsClick, viewerRefCode }, ref) {
    const current = rotatingTopics[rotatingTopicIndex];

    // When the admin has chosen custom templates for the hero carousel, it
    // replaces the speaker→podcast block; otherwise the default block renders.
    // Keyed on `nomineeKey` so this reads the entry getServerSideProps seeded —
    // the decision is already correct at first paint, with no post-hydration
    // layout swap (see the hook's own note on why the two keys must match).
    const { templates } = useNominationCustomShareTemplates({
      podcastId,
      identifier: xHandle,
      cacheKey: nomineeKey,
    });
    const carouselSlides = selectCarouselTemplates(templates).map((t) => ({
      slot: t.slot,
      imageUrl: t.image_url,
    }));
    const defaultTitle = `Get ${nominationData.speaker.name} on ${nominationData.podcast.name}`;
    const displayTitle = customTitle || defaultTitle;

    const [isEditingTitle, setIsEditingTitle] = useState(false);
    const [editValue, setEditValue] = useState(displayTitle);
    const [isSaving, setIsSaving] = useState(false);

    const handleEditStart = () => {
      setEditValue(customTitle || "");
      setIsEditingTitle(true);
    };

    const handleEditCancel = () => {
      setIsEditingTitle(false);
      setEditValue(displayTitle);
    };

    const handleEditSave = async () => {
      if (!podcastId || !xHandle) return;
      const trimmed = editValue.trim();
      // If empty or same as default, clear custom title
      const newTitle = trimmed && trimmed !== defaultTitle ? trimmed : null;

      setIsSaving(true);
      try {
        const accessToken = await getFEAccessToken();
        if (!accessToken) {
          toast.error("Authentication required");
          setIsSaving(false);
          return;
        }
        const res = await fetch(`/api/v2/podcasts/${podcastId}/nominations/${encodeURIComponent(xHandle)}/metadata`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ custom_title: newTitle }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Failed to save");
        onCustomTitleSaved?.(newTitle);
        setIsEditingTitle(false);
        toast.success("Title updated");
      } catch (err) {
        toast.error("Failed to save title");
      } finally {
        setIsSaving(false);
      }
    };

    return (
      <section ref={ref} className="hero-section">
        {/* Narrative Header Unit — title + topic tell one complete story */}
        <div className="space-y-6">
          {isEditingTitle ? (
            <div className="space-y-2">
              <input
                type="text"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                placeholder={defaultTitle}
                className="w-full font-author text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-[-0.03em] text-gray-900 dark:text-white leading-[1.06] bg-transparent border-b-2 border-dld-violet/50 focus:border-dld-violet outline-none pb-1"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleEditSave();
                  if (e.key === "Escape") handleEditCancel();
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  onClick={handleEditSave}
                  disabled={isSaving}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-dld-violet text-white hover:bg-dld-violet/90 transition-colors disabled:opacity-50"
                >
                  {isSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                  Save
                </button>
                <button
                  onClick={handleEditCancel}
                  disabled={isSaving}
                  className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                >
                  <X className="w-3 h-3" />
                  Cancel
                </button>
                <span className="text-xs text-gray-400">Empty = default title</span>
              </div>
            </div>
          ) : (
            <div className="group relative">
              {/* The delphi display ramp (explore.module.css .heroTitle:
                  Author 500, -0.03em, tall clamp) in place of the old bold
                  ramp — the page's loudest register signal. */}
              <h1 className="font-author text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-[-0.03em] text-gray-900 dark:text-white leading-[1.06]">
                {displayTitle}
              </h1>
              {isAdmin && (
                <button
                  onClick={handleEditStart}
                  className="absolute -right-8 top-1 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded hover:bg-gray-200 dark:hover:bg-gray-700"
                  title="Edit title"
                >
                  <Pencil className="w-4 h-4 text-gray-400" />
                </button>
              )}
            </div>
          )}

          {/* Derived categories + this nomination's tags, already flattened into chips
              upstream (see NominationData.taxonomy) — the component never re-derives
              them. Renders nothing when the pairing has no taxonomy yet. */}
          <TaxonomyChips chips={nominationData.taxonomy} max={4} />

          {/* "To discuss" — single-line split chip: [↑ votes] [icon  topic text...] */}
          {rotatingTopics.length > 0 && current && (
            <div className="flex flex-col gap-1.5 pt-0.5">
              <span className="text-[11px] font-semibold tracking-[0.18em] uppercase text-dld-goldInk pl-0.5">
                to discuss
              </span>
              <div className="inline-flex items-stretch self-start max-w-xl min-w-0 rounded-xl overflow-hidden border border-gray-200/80 dark:border-dld-white/[0.08] text-sm">
                {/* Upvote — functional left segment */}
                <button
                  onClick={() => current.id && onUpvote?.(current.id, current.type ?? "statement")}
                  className={`flex items-center gap-1 px-3 flex-shrink-0 border-r transition-colors ${
                    current.has_voted
                      ? "border-dld-violet/30 bg-dld-violet/[0.10] text-dld-violet"
                      : "border-gray-200/80 dark:border-dld-white/[0.08] bg-white/70 dark:bg-dld-white/[0.04] text-gray-500 dark:text-gray-400 hover:bg-gray-100/60 dark:hover:bg-dld-white/[0.07] hover:text-dld-violet dark:hover:text-dld-violet"
                  }`}
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span className="font-semibold text-xs tabular-nums">{formatNumber(current.votes)}</span>
                </button>

                {/* Topic content — scrolls to shape section */}
                <button
                  onClick={onScrollToShape}
                  className="flex items-center gap-2 px-3 py-2.5 min-w-0 bg-white/70 dark:bg-dld-white/[0.04] text-gray-800 dark:text-gray-100 hover:bg-violet-50/50 dark:hover:bg-dld-violet/5 transition-colors cursor-pointer"
                >
                  <span className="flex-shrink-0 text-amber-500">
                    {current.type === "question"
                      ? <HelpCircle className="w-3.5 h-3.5" />
                      : <Lightbulb className="w-3.5 h-3.5" />
                    }
                  </span>
                  <span className="font-medium truncate">{current.topic}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Speaker + Podcast Row — replaced by the rotating share carousel
            (all viewports) when the admin has selected hero-carousel templates. */}
        {carouselSlides.length > 0 ? (
          <HeroShareCarousel
            slides={carouselSlides}
            podcastSlug={nominationData.podcast.slug}
            xHandle={xHandle ?? nominationData.speaker.handle}
            viewerRefCode={viewerRefCode}
          />
        ) : (
        <div className="flex items-center justify-between max-w-lg mx-auto pt-14 pb-6 overflow-visible">
          {/* Click-through to the speaker profile intentionally disabled for now. */}
          <div className="group flex-shrink-0">
            <div className="relative w-32 h-32 md:w-40 md:h-40 transition-all">
              {/* Gradient Glow Layers - Gold. Static: this blurred gradient sits on
                  the page forever, and animate-pulse repaints the whole blur every
                  frame at idle (profiler-flagged jank). Keep the glow, drop the pulse. */}
              <div className="absolute -inset-3 rounded-full opacity-50 blur-xl bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3" />
              <div className="absolute -inset-2 rounded-full opacity-40 blur-lg bg-gradient-to-r from-dld-gold3 via-dld-gold2 to-dld-gold1" style={{ animationDelay: "150ms" }} />

              {/* Gold Ring */}
              <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[3px]">
                <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[4px] overflow-hidden">
                  <NomineeAvatar
                    src={nominationData.speaker.image}
                    name={nominationData.speaker.name}
                    initialsClassName="text-3xl md:text-4xl"
                    priority
                    sizes="(min-width: 768px) 160px, 128px"
                  />
                </div>
              </div>
            </div>
          </div>

          <BlinkerArrow size="lg" duration={5000} />

          <div className="relative w-32 h-32 md:w-40 md:h-40 flex-shrink-0 overflow-visible">
            {/* Click-through to the podcast page intentionally disabled for now. */}
            <div className="group block w-full h-full relative overflow-visible">
              <div className="relative w-full h-full transition-all overflow-visible">
                {/* Gradient Glow Layers - Purple. Static for the same reason as the
                    gold glow above: no perpetual animate-pulse repaint at idle. */}
                <div className="absolute -inset-3 rounded-2xl opacity-50 blur-xl pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }} />
                <div className="absolute -inset-2 rounded-2xl opacity-40 blur-lg pointer-events-none" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)", animationDelay: "150ms" }} />

                {/* Purple Gradient Ring */}
                <div className="absolute inset-0 rounded-2xl p-[3px]" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}>
                  <div className="w-full h-full rounded-xl bg-white dark:bg-[#0e0b16] p-[4px]">
                    <Image
                      src={nominationData.podcast.image}
                      alt={nominationData.podcast.name}
                      width={160}
                      height={160}
                      sizes="160px"
                      priority
                      className="w-full h-full object-cover rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Host avatar overlay — sibling of the podcast NextLink so each
                host can have its own link without nested anchors. */}
            {showSpeakerOverlay && (
              <HostsAvatarStack
                hosts={hostProfiles ?? []}
                isAdmin={!!isAdmin}
                onAddClick={onAddHostsClick}
              />
            )}
          </div>
        </div>
        )}
      </section>
    );
  }
);
