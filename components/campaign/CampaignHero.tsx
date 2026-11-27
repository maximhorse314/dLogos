"use client";

import React from "react";
import Image from "next/image";
import type { CampaignWithCounts } from "@/interfaces/campaign";

interface CampaignHeroProps {
  campaign: CampaignWithCounts;
}

export function CampaignHero({ campaign }: CampaignHeroProps) {
  // Use campaign's hero image if available, fallback to default
  const heroImageUrl = campaign.hero_image_url || "/renee.webp";
  const altText = campaign.title || "Campaign hero image";

  return (
    <div className="relative">
      {heroImageUrl.startsWith("/") ? (
        // Local image - use Next.js Image with known dimensions
        <Image
          src={heroImageUrl}
          alt={altText}
          width={800}
          height={533}
          className="w-full h-auto rounded-2xl object-cover shadow-lg"
          priority
        />
      ) : (
        // Remote hero art: through the optimizer like the local branch above,
        // so an arbitrary campaign image URL is resized rather than shipped whole.
        <Image
          src={heroImageUrl}
          alt={altText}
          width={1200}
          height={500}
          sizes="(min-width: 1024px) 900px, 100vw"
          className="w-full h-auto rounded-2xl object-cover shadow-lg max-h-[500px]"
          priority
        />
      )}
    </div>
  );
}
