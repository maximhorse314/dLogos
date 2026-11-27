"use client";

import React, { useState, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DollarSign, Loader2, Info } from "lucide-react";
import { captureEvent } from "@/utils/analytics";
import { formatCurrency } from "@/utils/utils";
import { usePetitionBackers } from "@/hooks/usePetitionBackers";
import { getAvatarImageUrl, getInitials, truncateBio, generateDisplayName } from "@/utils/utils";
import { PetitionBacker } from "@/interfaces/petition";

// Mock contributors data - replace with API call
const mockContributors = [
  {
    id: "1",
    name: "Tyler Durden",
    x_handle: "@TylerDurden",
    bio: "Bitcoin Trader",
    image_url: "/faces/tyler.jpg",
    amount: 200000,
    comment: "I will double it.",
    verified: true,
    recent: true
  },
  {
    id: "2",
    name: "Harry Stebbings",
    x_handle: "@HarryStebbings",
    bio: "Founder of 20VC",
    image_url: "/faces/stebbing.jpg",
    amount: 100000,
    comment: "Murdered for a watch In prime London!",
    verified: true,
    recent: false
  }
];

interface TopContributorsBannerProps {
  petitionSlug: string;
  petitionTitle: string;
  petitionStatus?: string;
  className?: string;
}

export function TopContributorsBanner({
  petitionSlug,
  petitionTitle,
  petitionStatus,
  className = ""
}: TopContributorsBannerProps) {
  const { data, error, isLoading } = usePetitionBackers(petitionSlug);

  // Track image load errors by contributor id
  const [imageErrorIds, setImageErrorIds] = React.useState<Record<string, boolean>>({});

  // Fade in/out functionality for contributor pills
  const [currentContributorIndex, setCurrentContributorIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Track screen size for responsive behavior
  useEffect(() => {
    const checkScreenSize = () => {
      setIsMobile(window.innerWidth < 768);
    };

    checkScreenSize();
    window.addEventListener("resize", checkScreenSize);

    return () => window.removeEventListener("resize", checkScreenSize);
  }, []);

  // Create contributors array with mock data for specific slug
  const apiContributors = data?.data?.backers?.map((backer: PetitionBacker) => ({
    id: backer.backer_id,
    bio: backer.backer?.bio || "",
    name: generateDisplayName(backer.backer),
    image_url: backer.backer?.image_url || "",
    amount: backer.total_amount || 0,
    verified: !!backer.backer?.x_handle, // Example: treat as verified if x_handle exists
    isMockData: false, // Flag to identify API data
  })) ?? [];

  // Add isMockData flag to mock contributors
  const mockContributorsWithFlag = mockContributors.map(contributor => ({
    ...contributor,
    isMockData: true
  }));

  // Combine mock data with API data for specific petition slug
  const contributors = petitionSlug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? [...mockContributorsWithFlag, ...apiContributors]
    : apiContributors;

  // Update totals to include mock data for specific slug
  const mockTotalAmount = petitionSlug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? mockContributorsWithFlag.reduce((sum, contributor) => sum + contributor.amount, 0)
    : 0;
  const mockContributorCount = petitionSlug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? mockContributorsWithFlag.length
    : 0;

  const totalContributions = (data?.data?.currentAmount ?? 0);
  const goalAmount = data?.data?.goalAmount ?? 0;
  const contributorCount = (data?.data?.totalBackersCount ?? 0) + mockContributorCount;

  // Show top contributors (sorted by amount)
  const sortedContributors = [...contributors].sort((a, b) => b.amount - a.amount);
  const topTwoContributors = sortedContributors.slice(0, 2);
  const otherContributors = sortedContributors.slice(2, 8); // Show up to 6 more

  // Fade in/out effect for other contributors
  useEffect(() => {
    const itemsPerView = isMobile ? 2 : 4;
    if (otherContributors.length <= itemsPerView) return; // Don't cycle if all fit

    const interval = setInterval(() => {
      setIsTransitioning(true);

      setTimeout(() => {
        setCurrentContributorIndex((prev) => {
          const maxIndex = Math.max(0, otherContributors.length - itemsPerView);
          return (prev + 1) > maxIndex ? 0 : prev + 1;
        });

        // Add a slight delay before fading back in for smoother transition
        setTimeout(() => {
          setIsTransitioning(false);
        }, 100);
      }, 400); // Longer fade out duration
    }, 4000); // Slightly longer interval for better UX

    return () => clearInterval(interval);
  }, [otherContributors.length, isMobile]);

  const handleImageError = (id: string) => {
    setImageErrorIds((prev) => ({ ...prev, [id]: true }));
  };

  // Helper function to get the correct image URL based on data source
  const getContributorImageUrl = (contributor: any) => {
    if (contributor.isMockData) {
      return contributor.image_url; // Use raw image_url for mock data
    }
    return getAvatarImageUrl(contributor.image_url); // Use transformed URL for API data
  };

  const handlePledgeClick = () => {
    captureEvent("petition_v1:top_contributor_action", {
      action: "pledge_click",
      petition_title: petitionTitle,
      petition_slug: petitionSlug
    });
  };

  const handleViewAllContributors = () => {
    captureEvent("petition_v1:top_contributor_action", {
      action: "view_contributors",
      petition_title: petitionTitle
    });
    // Scroll to contributors section or open modal
  };

  // Show loading state
  if (isLoading) {
    return (
      <div className={`mb-4 max-w-screen-xl mx-auto px-2 md:px-0 ${className}`}>
        <div className="bg-gradient-to-r from-purple-100 to-blue-100 dark:from-purple-950/30 dark:to-blue-950/30 border border-purple-300 dark:border-purple-800 rounded-lg p-3 md:p-6">
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-purple-600 dark:text-purple-400" />
            <span className="ml-2 text-purple-700 dark:text-purple-300">Loading contributors...</span>
          </div>
        </div>
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className={`mb-4 max-w-screen-xl mx-auto px-2 md:px-0 ${className}`}>
        <div className="bg-gradient-to-r from-red-100 to-red-50 dark:from-red-950/30 dark:to-red-900/30 border border-red-300 dark:border-red-800 rounded-lg p-3 md:p-6">
          <div className="flex items-center justify-center py-4">
            <span className="text-red-700 dark:text-red-300 text-sm">
              Unable to load contributors. Please try again later.
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Don't show banner if no contributors
  if (!contributors || contributors.length === 0) {
    return null;
  }

  return (
    <div className={`mb-4 max-w-screen-xl mx-auto px-2 md:px-0 pb-2 ${className}`}>
      <div className="bg-gradient-to-r from-purple-100 to-blue-100 dark:from-purple-950/30 dark:to-blue-950/30 border border-purple-300 dark:border-purple-800 rounded-lg p-3 md:p-6">

        {/* Mobile Layout - Simplified Stack */}
        <div className="md:hidden">
          {/* Header */}
          <div className="flex items-center gap-2 mb-3">
            <div>
              <h3 className="text-base font-semibold text-purple-800 dark:text-purple-200">
                🚀 Top Catalysts 
              </h3>
              <div className="flex items-center gap-1">
                <p className="text-purple-700 dark:text-purple-300 text-sm">
                  Pledge now, pay later
                </p>
                <Popover>
                  <PopoverTrigger asChild>
                    <button className="focus:outline-none">
                      <Info className="w-3 h-3 text-purple-600 dark:text-purple-400 cursor-help" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="bottom" className="max-w-xs p-3" sideOffset={5}>
                    <p className="text-xs text-gray-700 dark:text-gray-300">
                      When both speakers accept, you&apos;ll be notified via email and can edit or cancel your pledge at any time. All funds go to a charity you help choose.
                    </p>
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </div>

          {/* Top Contributors - Mobile Layout */}
          <div className="space-y-2 mb-4">
            {topTwoContributors.map((contributor, index) => (
              <div key={contributor.id} className="relative flex items-center gap-2 bg-white/90 dark:bg-gray-800/70 rounded-lg px-3 py-2 shadow-sm">
                {/* Rank badge */}
                <div className="absolute -top-1 -left-1 w-4 h-4 bg-purple-500 text-white text-xs font-bold rounded-full flex items-center justify-center z-10">
                  {index + 1}
                </div>

                {/* Avatar or fallback */}
                <div className="relative">
                  {(!contributor.image_url || imageErrorIds[contributor.id]) ? (
                    <div className="w-8 h-8 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-xs select-none">
                      {getInitials(contributor.name)}
                    </div>
                  ) : (
                    <Image
                      src={getContributorImageUrl(contributor) || ""}
                      alt={contributor.name}
                      width={32}
                      height={32}
                      className="w-8 h-8 rounded-full object-cover"
                      onError={() => handleImageError(contributor.id)}
                    />
                  )}
                  {contributor.verified && !imageErrorIds[contributor.id] && contributor.image_url && (
                    <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-blue-500 rounded-full flex items-center justify-center">
                      <svg className="w-1.5 h-1.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                      {contributor.name}
                    </span>
                    <span className="text-sm font-bold text-purple-600 dark:text-purple-400">
                      {formatCurrency(contributor.amount)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Other Contributors - Mobile */}
          {otherContributors.length > 0 && (
            <div className="mb-4 min-h-[32px] relative">
              <div className={`flex items-center gap-0.5 transition-all duration-700 ease-in-out ${isTransitioning ? "opacity-0 transform translate-y-2 scale-95 blur-sm" : "opacity-100 transform translate-y-0 scale-100 blur-0"}`}>
                {otherContributors.slice(currentContributorIndex, currentContributorIndex + 2).map((contributor) => (
                  <div key={contributor.id} className="flex items-center gap-1 bg-white/70 dark:bg-gray-800/50 rounded-md px-1.5 py-1 text-xs flex-shrink-0 min-w-0 max-w-[42%]">
                    <div className="relative flex-shrink-0">
                      {(!contributor.image_url || imageErrorIds[contributor.id]) ? (
                        <div className="w-4 h-4 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-[10px] select-none">
                          {getInitials(contributor.name)}
                        </div>
                      ) : (
                        <Image
                          src={getContributorImageUrl(contributor) || ""}
                          alt={contributor.name}
                          width={16}
                          height={16}
                          className="w-4 h-4 rounded-full object-cover"
                          onError={() => handleImageError(contributor.id)}
                        />
                      )}
                      {contributor.verified && !imageErrorIds[contributor.id] && contributor.image_url && (
                        <div className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-blue-500 rounded-full flex items-center justify-center">
                          <svg className="w-1 h-1 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
                          </svg>
                        </div>
                      )}
                    </div>
                    <span className="font-medium text-gray-700 dark:text-gray-300 truncate min-w-0 max-w-[60px]">
                      {contributor.name}
                    </span>
                    <span className="font-semibold text-purple-600 dark:text-purple-400 flex-shrink-0 text-[11px]">
                      {formatCurrency(contributor.amount)}
                    </span>
                  </div>
                ))}
                {otherContributors.length > 2 && (
                  <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-md px-1.5 py-1 text-xs flex-shrink-0">
                    <span className="text-gray-600 dark:text-gray-400 text-[11px]">
                      +{otherContributors.length - 2} more
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mobile Pledge Card */}
          <div className="bg-white dark:bg-gray-800 rounded-lg p-3 shadow-sm border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-lg font-bold">
                  {formatCurrency(totalContributions)}
                </div>
                <div className="text-xs text-gray-600 dark:text-gray-400">
                  {contributorCount} pledged
                </div>
              </div>
              <div className="text-right">
                <span className="text-xs text-gray-500 dark:text-gray-400">Goal: </span>
                <span className="text-xs text-yellow-600 dark:text-yellow-400 font-semibold">
                  {formatCurrency(goalAmount)}
                </span>
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 mb-2">
              <div
                className="bg-gradient-to-r from-purple-500 to-purple-600 h-2 rounded-full transition-all duration-500 ease-in-out"
                style={{ width: `${Math.min((totalContributions / goalAmount) * 100, 100)}%` }}
              ></div>
            </div>
            <div className="text-center mb-3">
              <span className="text-xs text-gray-500 dark:text-gray-400 font-bold">
                {Math.round((totalContributions / goalAmount) * 100)}% funded
              </span>
            </div>

            {/* Pledge button */}
            <Link href={`/petitions/${petitionSlug}/pledge`} prefetch={true}>
              <Button
                onClick={handlePledgeClick}
                size="sm"
                className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-semibold px-3 py-2 rounded-md transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg relative overflow-hidden group"
              >
                <span className="relative z-10 flex items-center justify-center">
                  <DollarSign className="mr-1 h-3 w-3" />
                  <span className="text-xs">Pledge now</span>
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Desktop Layout - Keep Original Complex Layout */}
        <div className="hidden md:flex md:items-center gap-4">
          {/* Left section - Icon and content */}
          <div className="flex items-start gap-3 flex-1 min-h-0">
            {/* Icon */}
            <div className="flex-shrink-0 w-8 h-8 bg-purple-200 dark:bg-purple-900 rounded-full flex items-center justify-center mt-1">
              <svg className="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            </div>

            <div className="flex-grow min-w-0 overflow-hidden">
              {/* Title and subtitle */}
              <h3 className="text-lg font-semibold text-purple-800 dark:text-purple-200 mb-1">
                🚀 Top Catalysts
              </h3>
              <p className="text-purple-700 dark:text-purple-300 text-sm mb-3">
              Pledge now, pay later. When both speakers accept, you&apos;ll be notified via email and can edit or cancel your pledge at any time. All funds go to a charity you help choose.
              </p>

              {/* Top Contributors - Desktop Display */}
              <div className="mb-4 flex-1 min-h-0 overflow-hidden">
                <div className="flex flex-wrap gap-2 mb-3 pt-3 pl-3">
                  {topTwoContributors.map((contributor, index) => (
                    <div key={contributor.id} className="relative flex items-center gap-2 bg-white/90 dark:bg-gray-800/70 rounded-xl px-3 py-2 max-w-xs shadow-sm">
                      {/* Rank badge */}
                      <div className="absolute -top-2 -left-2 w-6 h-6 bg-purple-500 text-white text-xs font-bold rounded-full flex items-center justify-center z-10">
                        {index + 1}
                      </div>

                      {/* Avatar or fallback */}
                      <div className="relative">
                        {(!contributor.image_url || imageErrorIds[contributor.id]) ? (
                          <div className="w-12 h-12 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-base select-none">
                            {getInitials(contributor.name)}
                          </div>
                        ) : (
                          <Image
                            src={getContributorImageUrl(contributor) || ""}
                            alt={contributor.name}
                            width={48}
                            height={48}
                            className="w-12 h-12 rounded-full object-cover"
                            onError={() => handleImageError(contributor.id)}
                          />
                        )}
                        {contributor.verified && !imageErrorIds[contributor.id] && contributor.image_url && (
                          <div className="absolute -top-1 -right-1 w-5 h-5 bg-blue-500 rounded-full flex items-center justify-center">
                            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                        )}
                      </div>

                      {/* Info */}
                      <div className="flex flex-col min-w-0">
                        <span className="text-base font-semibold text-gray-900 dark:text-white truncate">
                          {contributor.name}
                        </span>
                        <span className="text-sm text-gray-600 dark:text-gray-400 truncate" title={contributor.bio}>
                          {truncateBio(contributor.bio, 20)}
                        </span>
                        <span className="text-lg font-bold text-purple-600 dark:text-purple-400">
                          {formatCurrency(contributor.amount)}
                        </span>
                      </div>
                    </div>
                  ))}

                  {/* Who is Next Card */}

                  <Link href={`/petitions/${petitionSlug}/pledge`} prefetch={true}>
                    <div className="relative flex items-center gap-2 bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-800/20 dark:to-gray-700/20 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2 max-w-xs shadow-sm hover:shadow-md transition-shadow cursor-pointer"
                      onClick={handlePledgeClick}>
                      {/* Question mark badge */}
                      <div className="absolute -top-2 -left-2 w-6 h-6 bg-gray-500 text-white text-xs font-bold rounded-full flex items-center justify-center z-10">
                        ?
                      </div>

                      {/* Avatar placeholder */}
                      <div className="relative">
                        <div className="w-12 h-12 bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-700 dark:to-gray-600 rounded-full flex items-center justify-center">
                          <svg className="w-6 h-6 text-gray-600 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        </div>
                      </div>

                      {/* Info */}
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-semibold text-gray-600 dark:text-gray-400">
                            Be the next<br />featured catalyst
                          </span>
                        </div>
                        <Link href={`/petitions/${petitionSlug}/pledge`} className="text-sm font-light text-gray-600 dark:text-gray-400 underline hover:text-gray-800 dark:hover:text-gray-200 transition-colors">
                          Pledge now
                        </Link>
                      </div>
                    </div>
                  </Link>
                </div>

                {/* Other Contributors - Desktop Display */}
                <div className="relative pl-3 min-h-[28px]" style={{ width: "calc(100% - 7rem)" }}>
                  <div className={`flex items-center gap-1 transition-all duration-700 ease-in-out ${isTransitioning ? "opacity-0 transform translate-y-2 scale-95 blur-sm" : "opacity-100 transform translate-y-0 scale-100 blur-0"}`}>
                    {otherContributors.slice(currentContributorIndex, currentContributorIndex + 4).map((contributor) => (
                      <div key={contributor.id} className="flex items-center gap-1 bg-white/70 dark:bg-gray-800/50 rounded-lg px-1.5 py-1 text-xs flex-shrink-0">
                        <div className="relative">
                          {(!contributor.image_url || imageErrorIds[contributor.id]) ? (
                            <div className="w-5 h-5 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-[10px] select-none">
                              {getInitials(contributor.name)}
                            </div>
                          ) : (
                            <Image
                              src={getContributorImageUrl(contributor) || ""}
                              alt={contributor.name}
                              width={20}
                              height={20}
                              className="w-5 h-5 rounded-full object-cover"
                              onError={() => handleImageError(contributor.id)}
                            />
                          )}
                          {contributor.verified && !imageErrorIds[contributor.id] && contributor.image_url && (
                            <div className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-blue-500 rounded-full flex items-center justify-center">
                              <svg className="w-1.5 h-1.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M5 13l4 4L19 7" />
                              </svg>
                            </div>
                          )}
                        </div>
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                          {contributor.name}
                        </span>
                        <span className="font-semibold text-purple-600 dark:text-purple-400">
                          {formatCurrency(contributor.amount)}
                        </span>
                      </div>
                    ))}
                    {otherContributors.length > 4 && (
                      <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg px-1.5 py-1 text-xs flex-shrink-0">
                        <span className="text-gray-600 dark:text-gray-400">
                          +{otherContributors.length - 4} more
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Subtle fade overlays for visual effect */}
                  <div className="absolute left-0 top-0 w-8 h-full bg-gradient-to-r from-purple-100 via-purple-100/50 to-transparent dark:from-purple-950/30 dark:via-purple-950/15 dark:to-transparent pointer-events-none opacity-90" />
                  <div className="absolute right-0 top-0 w-8 h-full bg-gradient-to-l from-purple-100 via-purple-100/50 to-transparent dark:from-purple-950/30 dark:via-purple-950/15 dark:to-transparent pointer-events-none opacity-90" />
                </div>
              </div>
            </div>
          </div>

          {/* Right section - Desktop Pledge Card */}
          <div className="flex-shrink-0 w-80">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700">
              {/* Progress bar */}
              <div className="mb-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs text-gray-500 dark:text-gray-400">Progress</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">Goal: <span className="text-yellow-600 dark:text-yellow-400 font-semibold">{formatCurrency(goalAmount)}</span></span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-purple-500 to-purple-600 h-2 rounded-full transition-all duration-500 ease-in-out"
                    style={{ width: `${Math.min((totalContributions / goalAmount) * 100, 100)}%` }}
                  ></div>
                </div>
                <div className="text-center mt-1">
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-bold">
                    {Math.round((totalContributions / goalAmount) * 100)}% funded
                  </span>
                </div>
              </div>

              {/* Pledged amount */}
              <div className="text-center mb-3">
                <div className="text-2xl font-bold">
                  {formatCurrency(totalContributions)}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  {contributorCount} pledged
                </div>
              </div>

              {/* Pledge button */}
              <Link href={`/petitions/${petitionSlug}/pledge`} prefetch={true}>
                <Button
                  onClick={handlePledgeClick}
                  className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-semibold px-6 py-3 rounded-lg transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg relative overflow-hidden group"
                >
                  <span className="relative z-10 flex items-center justify-center">
                    <DollarSign className="mr-2 h-4 w-4" />
                    <span className="text-sm">Pledge now</span>
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
} 
