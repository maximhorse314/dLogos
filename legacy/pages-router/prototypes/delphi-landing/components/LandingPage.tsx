import React, { useEffect, useMemo, useRef, useState } from "react";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { Nav } from "./Nav";
import { HeroVote } from "./HeroVote";
import { HowItWorks } from "./HowItWorks";
import { FeaturedNominations } from "./FeaturedNominations";
import { SignalBand } from "./SignalBand";
import { WhySection } from "./WhySection";
import { UseCasesSection } from "./UseCasesSection";
import { BlogSection } from "./BlogSection";
import { TrendingSection } from "./TrendingSection";
import { FaqSection } from "./FaqSection";
import { StepsCta } from "./StepsCta";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { landingFooterNominations } from "./footerNominations";
import {
  FALLBACK_DELPHI_LANDING_DATA,
  LandingDataProvider,
  type DelphiLandingData,
} from "./landingData";
import { recordLandingView } from "./analytics";

/**
 * Composition root: the vote-step hero, the mechanism in three moves,
 * use-case tabs, the featured nominations carousel over the open-nominations
 * row, why-grid with in-card demos, blog, gradient CTA band, footer. How it
 * works sits directly under the fold so the first question a newcomer has is
 * answered before the argument starts.
 *
 * Use cases sit ABOVE the receipts and the why-grid: "which of these am I?"
 * is a cheaper question than "why does this need to exist", so the reader
 * self-selects first and reads both the evidence and the argument already
 * knowing which side of it they are on.
 */
export function LandingPage({ data }: { data?: DelphiLandingData }) {
  // ?accent=gold: A/B variant per Ankit — primary buttons wear the brand's
  // vote gold instead of violet. A query toggle rather than an edit-in-place,
  // so both versions stay comparable in two tabs. Client-only read; the
  // default (violet) is what SSR paints either way.
  const [goldPrimary, setGoldPrimary] = useState(false);
  const viewCaptured = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gold = params.get("accent") === "gold";
    setGoldPrimary(gold);
    if (!viewCaptured.current) {
      recordLandingView({
        accent_variant: gold ? "gold" : "violet",
        hero_variant: "vote",
      });
      viewCaptured.current = true;
    }
  }, []);

  // Always passed, never fetched: this page also renders on the bare preview
  // route, which mounts no QueryClientProvider for the footer to fetch with.
  const footerNominations = useMemo(
    () => landingFooterNominations((data ?? FALLBACK_DELPHI_LANDING_DATA).featuredNominations),
    [data],
  );

  return (
    <LandingDataProvider data={data}>
      <div className={goldPrimary ? `${s.root} ${s.goldPrimary}` : s.root}>
        <Nav />
        <main>
          <HeroVote />
          <HowItWorks />
          <UseCasesSection />
          <FeaturedNominations />
          <SignalBand />
          <WhySection />
          <TrendingSection />
          <BlogSection />
          <FaqSection />
          <StepsCta />
        </main>
        <SiteFooter nominations={footerNominations} />
      </div>
    </LandingDataProvider>
  );
}
