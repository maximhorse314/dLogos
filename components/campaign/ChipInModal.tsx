"use client";

import Image from "next/image";
import { ExternalLink, X, Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampaignProgressStepsCompact } from "./CampaignProgressSteps";

import type { CampaignFlowStep } from "@/interfaces/campaign";

interface ChipInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNext: () => void;
  onSkip: () => void;
  onStepClick?: (step: CampaignFlowStep) => void;
  firstName: string;
  campaignTitle: string;
  gofundmeUrl: string;
  supporterCount: number;
  amountRaised?: number;
  donorCount?: number;
  heroImageUrl?: string;
}

// Format helpers for GoFundMe stats
function formatAmount(amount: number): string {
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(1)}M+`;
  if (amount >= 1000) return `$${Math.round(amount / 1000)}K+`;
  return `$${amount.toLocaleString()}`;
}

function formatDonors(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return count.toLocaleString();
}

export function ChipInModal({
  isOpen,
  onClose,
  onNext,
  onSkip,
  onStepClick,
  firstName,
  campaignTitle,
  gofundmeUrl,
  amountRaised,
  donorCount,
  heroImageUrl,
}: ChipInModalProps) {
  const handleChipIn = () => {
    window.open(gofundmeUrl, "_blank", "noopener,noreferrer");
    onNext();
  };

  if (!isOpen) return null;

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-gray-950">
      {/* Header + Progress Steps - Combined sticky */}
      <div className="sticky top-0 z-10 bg-white dark:bg-gray-950">
        <div className="h-safe-area-inset-top" />
        {/* Nav row */}
        <div className="flex items-center justify-between px-4 pt-3 pb-2">
          {heroImageUrl ? (
            <div className="w-10 h-10 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800">
              <Image
                src={heroImageUrl}
                alt=""
                width={40}
                height={40}
                sizes="40px"
                className="w-full h-full object-cover"
              />
            </div>
          ) : (
            <div className="w-10" />
          )}
          <button
            onClick={onClose}
            className="p-2 -mr-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        {/* Title row */}
        <div className="px-4 pb-3 border-b border-gray-100 dark:border-gray-900">
          <h1 className="font-author text-2xl md:text-4xl font-bold text-gray-900 dark:text-white text-center">
            {campaignTitle}
          </h1>
        </div>
        {/* Progress Steps */}
        <div className="border-b border-gray-100 dark:border-gray-900">
          <CampaignProgressStepsCompact currentStep="chip-in" onStepClick={onStepClick} />
        </div>
      </div>

      {/* Hero Image - smaller on mobile */}
      <div className="relative w-full h-28 md:h-64">
        <Image
          src={heroImageUrl || "/renee.webp"}
          alt={campaignTitle}
          fill
          sizes="(min-width: 768px) 768px, 100vw"
          className="object-cover"
          style={{ objectPosition: "center 75%" }}
        />
      </div>

      {/* Main Content */}
      <div className="flex flex-col flex-1">
        <div className="flex-1 px-4 py-4 md:py-8 sm:px-6 max-w-md mx-auto w-full">
          {/* Icon - smaller on mobile */}
          <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-pink-100 dark:bg-pink-900/30 flex items-center justify-center mb-3 md:mb-6">
            <Heart className="w-5 h-5 md:w-6 md:h-6 text-pink-500" />
          </div>

          {/* Content */}
          <h2 className="font-author text-lg md:text-xl font-semibold text-gray-900 dark:text-white mb-1 md:mb-2">
            Support the cause
          </h2>
          <p className="font-dm-sans text-sm md:text-base text-gray-500 dark:text-gray-400 mb-3 md:mb-6">
            {firstName}, your signature matters. If you&apos;re able, a donation
            helps the family cover legal and advocacy costs.
          </p>

          {/* GoFundMe Stats */}
          {amountRaised && amountRaised > 0 && (
            <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-xl p-3 md:p-4 mb-3 md:mb-4 border border-emerald-200 dark:border-emerald-800">
              <p className="font-author text-xl md:text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatAmount(amountRaised)} raised
              </p>
              {donorCount && donorCount > 0 && (
                <p className="font-dm-sans text-xs md:text-sm text-emerald-600/80 dark:text-emerald-400/80 mt-1">
                  by {formatDonors(donorCount)} donors on{" "}
                  <a
                    href={gofundmeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-emerald-700 dark:hover:text-emerald-300"
                  >
                    GoFundMe
                  </a>
                </p>
              )}
            </div>
          )}

          {/* Info card */}
          <div className="bg-gray-50 dark:bg-gray-900 rounded-xl p-3 md:p-4">
            <p className="font-dm-sans text-xs md:text-sm text-gray-600 dark:text-gray-400">
              Donations go directly to the family through their verified
              GoFundMe campaign.
            </p>
          </div>
        </div>

        {/* Bottom CTAs */}
        <div className="flex-shrink-0 border-t border-gray-100 dark:border-gray-900 bg-white dark:bg-gray-950 p-4 pb-safe">
          <div className="max-w-md mx-auto w-full space-y-2 md:space-y-3">
            {/* Primary CTA */}
            <Button
              onClick={handleChipIn}
              size="lg"
              className="w-full h-11 md:h-12 rounded-xl"
            >
              <ExternalLink className="w-4 h-4" />
              Donate via GoFundMe
            </Button>

            {/* Skip */}
            <Button
              onClick={onSkip}
              variant="ghost"
              className="w-full h-9 md:h-10 text-sm"
            >
              Skip for now
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
