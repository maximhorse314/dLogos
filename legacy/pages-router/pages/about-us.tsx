import { useState, useEffect } from "react";
import { LandingLayout } from "@/components/ui/layouts/LandingLayout";
import { PAGE_SEO } from "@/lib/seo";
import { DotNav, SECTIONS } from "@/components/about/primitives/DotNav";
import { SectionDivider } from "@/components/about/primitives/SectionDivider";
import { AboutHero } from "@/components/about/sections/AboutHero";
import { DecentralizingSection } from "@/components/about/sections/DecentralizingSection";
import { WhyDialogueSection } from "@/components/about/sections/WhyDialogueSection";
import { StewardingSection } from "@/components/about/sections/StewardingSection";
import { MissionVisionValues } from "@/components/about/sections/MissionVisionValues";
import { WhatWeBuildSection } from "@/components/about/sections/WhatWeBuildSection";
import { ZeitgeistDJSection } from "@/components/about/sections/ZeitgeistDJSection";
import { ClosingSection } from "@/components/about/sections/ClosingSection";
import { TeamSection } from "@/components/about/sections/TeamSection";

const ROYAL_PURPLE = "#311C83";
const GOLD_MID = "#FFCC5F";

export default function AboutUsPage() {
  const [scrollY, setScrollY] = useState(0);
  const [activeSection, setActiveSection] = useState("hero");

  // Parallax scroll tracking
  useEffect(() => {
    const handleScroll = () => setScrollY(window.scrollY);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // IntersectionObserver for active section tracking
  useEffect(() => {
    const observers: IntersectionObserver[] = [];
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (!el) return;
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setActiveSection(s.id);
        },
        { threshold: 0.3 }
      );
      observer.observe(el);
      observers.push(observer);
    });
    return () => observers.forEach((o) => o.disconnect());
  }, []);

  return (
    <LandingLayout seo={PAGE_SEO.aboutUs}>
      <div className="dark relative min-h-screen overflow-x-hidden">
        {/* Ambient background gradients */}
        <div className="fixed inset-0 pointer-events-none z-0">
          <div
            className="absolute left-1/2 w-[120vw] h-[60vh]"
            style={{
              top: "10%",
              transform: `translate(-50%, ${scrollY * -0.05}px)`,
              background: `radial-gradient(ellipse at center, ${ROYAL_PURPLE}18 0%, transparent 70%)`,
            }}
          />
          <div
            className="absolute w-[50vw] h-[50vh]"
            style={{
              top: "55%",
              right: "-10%",
              background: `radial-gradient(ellipse at center, ${GOLD_MID}08 0%, transparent 65%)`,
            }}
          />
        </div>

        {/* Dot nav */}
        <DotNav activeSection={activeSection} />

        {/* Sections */}
        <div className="relative z-[1]">
          <AboutHero />
          <SectionDivider />
          <DecentralizingSection />
          <SectionDivider />
          <WhyDialogueSection />
          <SectionDivider />
          <StewardingSection />
          <SectionDivider />
          <MissionVisionValues />
          <SectionDivider />
          <WhatWeBuildSection />
          <SectionDivider />
          <ZeitgeistDJSection />
          <SectionDivider />
          <ClosingSection />
          {/* <TeamSection /> */}
        </div>
      </div>
    </LandingLayout>
  );
}
