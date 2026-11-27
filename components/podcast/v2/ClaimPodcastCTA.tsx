"use client";

import { useState } from "react";
import { Mic } from "lucide-react";
import { ClaimPodcastModal } from "./ClaimPodcastModal";

interface ClaimPodcastCTAProps {
  podcastName: string;
}

export function ClaimPodcastCTA({ podcastName }: ClaimPodcastCTAProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <div className="flex items-center border-r border-border/50 pr-2 mr-1">
        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-md hover:bg-muted/50"
        >
          <Mic className="h-3 w-3 text-dld-violet flex-shrink-0" />
          <span className="hidden sm:inline">Is this your podcast?</span>
          <span className="sm:hidden">Claim podcast</span>
        </button>
      </div>

      <ClaimPodcastModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        podcastName={podcastName}
      />
    </>
  );
}
