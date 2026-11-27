"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { ClaimPodcastModal } from "@/components/podcast/v2/ClaimPodcastModal";

interface V3ClaimBannerProps {
  podcastName?: string;
}

export function V3ClaimBanner({ podcastName = "The Lunar Society" }: V3ClaimBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);

  if (dismissed) return null;

  return (
    <>
      <div className="relative bg-gradient-to-r from-dld-violet/90 via-dld-violet to-dld-violet/90 text-white overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_20%,rgba(255,204,95,0.08)_0%,transparent_60%)]" />
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <button onClick={() => setDismissed(true)} className="absolute top-1/2 -translate-y-1/2 right-4 sm:right-6 lg:right-8 text-white/60 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 pr-6">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Are you the host of this podcast?</p>
              <p className="text-xs text-white/70">Claim your page to customize it and engage with your community</p>
            </div>
            <Button variant="primary" size="sm" className="!bg-white !text-dld-violet hover:!bg-white/90 shadow-lg shadow-black/10 self-start sm:self-auto flex-shrink-0" onClick={() => setIsClaimModalOpen(true)}>
              Claim This Page
            </Button>
          </div>
        </div>
      </div>

      <ClaimPodcastModal
        isOpen={isClaimModalOpen}
        onClose={() => setIsClaimModalOpen(false)}
        podcastName={podcastName}
      />
    </>
  );
}
