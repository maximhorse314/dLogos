import React from "react";
import {
  BackersWallSection,
  NominationHero,
  SharePreviewSection,
  SponsorBar,
  SponsorsRowSection,
  WhyItMattersSection,
  sponsoredNominationData,
} from "@/prototypes/sponsored-nomination/components";

/**
 * Sponsored-nomination prototype — "Get Michael Saylor on JRE".
 *
 * Models a nomination flow where named sponsors back the appearance pot in
 * exchange for placement on the page itself and an "etch" in the generated
 * share card. Sponsor wordmarks appear in three places by design:
 *
 *   1. Top "Presented by" bar (above the hero)
 *   2. Detailed sponsor grid in the middle of the page
 *   3. Etched into the OG share card preview
 *   4. Bottom thank-you bar
 *
 * Lives at `/prototypes/saylor-on-rogan` — preview-only via the .preview.tsx
 * extension (excluded from prod build).
 */
export default function SaylorOnRoganPreviewPage() {
  const data = sponsoredNominationData;
  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <SponsorBar data={data} variant="top" />
      <main className="mx-auto max-w-6xl">
        <NominationHero data={data} />
        <WhyItMattersSection data={data} />
        <SponsorsRowSection data={data} />
        <SharePreviewSection data={data} />
        <BackersWallSection data={data} />
      </main>
      <SponsorBar data={data} variant="bottom" />
    </div>
  );
}
