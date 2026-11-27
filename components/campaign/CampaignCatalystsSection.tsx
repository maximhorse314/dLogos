"use client";

import React, { useState } from "react";
import { Plus, Pencil, ExternalLink, Info, Users, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCampaignCatalysts } from "@/hooks/useCampaignCatalysts";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { CatalystInterestModal } from "./CatalystInterestModal";
import { CampaignCatalystManager } from "./CampaignCatalystManager";
import type { CampaignCatalyst } from "@/interfaces/campaign";
import Image from "next/image";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface CampaignCatalystsSectionProps {
  campaignSlug: string;
  className?: string;
}

// Detect social platform from URL
function getSocialPlatform(url: string): "twitter" | "linkedin" | "website" {
  if (url.includes("twitter.com") || url.includes("x.com")) return "twitter";
  if (url.includes("linkedin.com")) return "linkedin";
  return "website";
}

// Get social icon based on platform
function SocialIcon({ platform }: { platform: "twitter" | "linkedin" | "website" }) {
  if (platform === "twitter") {
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  }
  if (platform === "linkedin") {
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    );
  }
  return <ExternalLink className="w-4 h-4" />;
}

// Catalyst Card component with teal gradient border
interface CatalystCardProps {
  catalyst: CampaignCatalyst;
  isAdmin?: boolean;
  onEdit?: () => void;
}

function CatalystCard({ catalyst, isAdmin, onEdit }: CatalystCardProps) {
  const initial = catalyst.name.charAt(0).toUpperCase();
  const socialPlatform = catalyst.social_url ? getSocialPlatform(catalyst.social_url) : null;

  return (
    <div className="flex flex-col items-center text-center p-4 group relative rounded-xl hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
      {/* Admin edit button */}
      {isAdmin && onEdit && (
        <button
          onClick={onEdit}
          className="absolute top-2 right-2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity"
          title="Edit catalyst"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Avatar with teal gradient border and breathing room */}
      <div className="relative mb-3">
        {/* Outer gradient ring */}
        <div
          className="rounded-full p-[3px]"
          style={{
            background: "linear-gradient(135deg, #2DD4BF, #22D3EE, #34D399)",
          }}
        >
          {/* Gap/breathing room - matches background */}
          <div className="rounded-full p-[4px] bg-white dark:bg-gray-950">
            {/* Inner avatar container */}
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center overflow-hidden">
              {catalyst.image_url ? (
                <Image
                  src={catalyst.image_url}
                  alt={catalyst.name}
                  width={80}
                  height={80}
                  sizes="(min-width: 640px) 80px, 64px"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xl sm:text-2xl font-bold text-teal-600 dark:text-teal-400">
                  {initial}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Name */}
      <h3 className="font-author font-semibold text-gray-900 dark:text-white text-sm sm:text-base">
        {catalyst.name}
      </h3>

      {/* Descriptor */}
      {catalyst.descriptor && (
        <p className="font-dm-sans text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
          {catalyst.descriptor}
        </p>
      )}

      {/* Social link */}
      {catalyst.social_url && socialPlatform && (
        <a
          href={catalyst.social_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 p-1.5 text-gray-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
          title={`Visit ${catalyst.name}'s profile`}
        >
          <SocialIcon platform={socialPlatform} />
        </a>
      )}
    </div>
  );
}

export function CampaignCatalystsSection({
  campaignSlug,
  className = "",
}: CampaignCatalystsSectionProps) {
  const { isAdmin, isLoaded: isAuthLoaded } = useIsAdmin();
  const { catalysts, isLoading, createCatalyst, updateCatalyst, deleteCatalyst, reorderCatalysts } =
    useCampaignCatalysts(campaignSlug);

  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [isInterestModalOpen, setIsInterestModalOpen] = useState(false);
  const [editingCatalyst, setEditingCatalyst] = useState<CampaignCatalyst | null>(null);

  // Handlers
  const handleAddCatalyst = () => {
    setEditingCatalyst(null);
    setIsManagerOpen(true);
  };

  const handleEditCatalyst = (catalyst: CampaignCatalyst) => {
    setEditingCatalyst(catalyst);
    setIsManagerOpen(true);
  };

  // Don't render if no catalysts and not admin (wait for auth to load first)
  if (!isLoading && isAuthLoaded && catalysts.length === 0 && !isAdmin) {
    return null;
  }

  const tooltipContent = (
    <div className="max-w-xs space-y-2">
      <p className="font-semibold">What&apos;s a Key Catalyst?</p>
      <p className="text-sm">
        A Key Catalyst is someone whose voice carries trust. By sharing or supporting this petition,
        they help ensure the right conversations actually happen — not just trend briefly and disappear.
      </p>
    </div>
  );

  return (
    <section className={`space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="font-author text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white">
            Key Catalysts
          </h2>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
                  <Info className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent
                side="right"
                className="max-w-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-lg p-3"
              >
                {tooltipContent}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
        {isAdmin && (
          <Button
            onClick={handleAddCatalyst}
            size="sm"
            className="gap-2 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0"
          >
            <Plus className="w-4 h-4" />
            Add Catalyst
          </Button>
        )}
      </div>

      {/* Subtext */}
      <p className="font-dm-sans text-gray-600 dark:text-gray-400 text-base">
        These individuals and orgs are lending their voice to ensure this moment doesn&apos;t fade into
        silence and that productive dialogue actually happens.
      </p>

      {/* Loading state */}
      {(isLoading || !isAuthLoaded) && (
        <div className="py-8 flex items-center justify-center">
          <div className="flex items-center space-x-2">
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
          </div>
        </div>
      )}

      {/* Empty state for admin */}
      {!isLoading && isAuthLoaded && catalysts.length === 0 && isAdmin && (
        <div className="relative py-12 text-center rounded-2xl overflow-hidden bg-gradient-to-br from-teal-50 via-cyan-50 to-emerald-50 dark:from-teal-950/30 dark:via-cyan-950/30 dark:to-emerald-950/30 border border-teal-200/50 dark:border-teal-800/50">
          {/* Decorative gradient orbs */}
          <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-teal-400/20 to-cyan-400/20 rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-24 h-24 bg-gradient-to-br from-emerald-400/20 to-teal-400/20 rounded-full blur-2xl" />

          <div className="relative z-10">
            {/* Icon */}
            <div className="mx-auto w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 flex items-center justify-center mb-4 shadow-lg shadow-teal-500/25">
              <Users className="w-7 h-7 text-white" />
            </div>

            <h3 className="font-author text-lg font-semibold text-gray-900 dark:text-white mb-2">
              No key catalysts yet
            </h3>
            <p className="text-gray-600 dark:text-gray-400 mb-5 max-w-sm mx-auto px-4">
              Add individuals or organizations lending their voice to amplify this campaign.
            </p>
            <Button
              onClick={handleAddCatalyst}
              className="bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0 px-6"
            >
              <Plus className="w-4 h-4 mr-2" />
              Add First Catalyst
            </Button>
          </div>
        </div>
      )}

      {/* Catalysts Grid */}
      {catalysts.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-4">
          {catalysts.map((catalyst) => (
            <CatalystCard
              key={catalyst.id}
              catalyst={catalyst}
              isAdmin={isAdmin}
              onEdit={() => handleEditCatalyst(catalyst)}
            />
          ))}
        </div>
      )}

      {/* Soft CTA */}
      {!isLoading && isAuthLoaded && (
        <div className="pt-6 border-t border-gray-100 dark:border-gray-800">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 text-center sm:text-left">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-500" />
              <span className="font-dm-sans text-gray-600 dark:text-gray-400">
                Interested in becoming a Key Catalyst?
              </span>
            </div>
            <button
              onClick={() => setIsInterestModalOpen(true)}
              className="font-dm-sans font-medium text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 underline underline-offset-2 decoration-teal-600/30 hover:decoration-teal-600 transition-colors"
            >
              Reach out to partner with us
            </button>
          </div>
        </div>
      )}

      {/* Interest Modal */}
      <CatalystInterestModal
        isOpen={isInterestModalOpen}
        onClose={() => setIsInterestModalOpen(false)}
        campaignSlug={campaignSlug}
      />

      {/* Admin Manager Modal */}
      <CampaignCatalystManager
        isOpen={isManagerOpen}
        onClose={() => {
          setIsManagerOpen(false);
          setEditingCatalyst(null);
        }}
        campaignSlug={campaignSlug}
        catalysts={catalysts}
        editingCatalyst={editingCatalyst}
        onCreate={createCatalyst}
        onUpdate={updateCatalyst}
        onDelete={deleteCatalyst}
        onReorder={reorderCatalysts}
      />
    </section>
  );
}

export default CampaignCatalystsSection;
