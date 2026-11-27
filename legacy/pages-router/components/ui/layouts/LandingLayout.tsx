import * as React from "react";
import dynamic from "next/dynamic";
import { cn } from "utils/utils";
import Navbar from "@/components/Navbar";
import { SiteFooter } from "@/components/footer/SiteFooter";
import SEOHead, { SEOHeadProps } from "@/components/SEOHead";
import { useBrand } from "@/contexts/BrandContext";
import { Toaster as SonnerToaster } from "sonner";

// See AuthenticationFlow.tsx for why this is dynamic rather than static: this
// file is reachable from Navbar.tsx's chrome on every page, so a static import
// here defeated AppLayout.tsx's own dynamic import of the same component.
const OnboardingFlow = dynamic(
  () => import("@/components/auth/OnboardingFlow").then((m) => m.OnboardingFlow),
  { ssr: false }
);

interface LandingLayoutProps {
  children: React.ReactNode;
  hero?: React.ComponentType<{ className?: string }>;
  className?: string;
  heroClassName?: string;
  seo?: SEOHeadProps;
}

export const LandingLayout: React.FC<LandingLayoutProps> = ({
  children,
  hero: Hero,
  className,
  heroClassName,
  seo,
}) => {
  const brand = useBrand();

  return (
    <>
      {seo && <SEOHead {...seo} />}
      <div className={cn("flex flex-col bg-dld-black", className)}>
        <Navbar />
        <SonnerToaster
          position="top-center"
          richColors
          closeButton
          toastOptions={{
            className: "border border-white/10 bg-[#101010] text-white",
          }}
        />
        {/* Main Content */}
        <main className="flex-1">
          {Hero && (
            <section
              className={cn("h-full flex-1 bg-gradient-to-r from-dld-violetDark via-dld-violetMid to-dld-violetLight md:min-h-screen relative flex items-center justify-center", heroClassName)}
            >
              <Hero />
            </section>
          )}
          {children}
        </main>
        {/* Footer - hidden on Podcast Shaper */}
        {brand.id !== "podcastshaper" && <SiteFooter />}
        {/* Onboarding overlay trigger via ?auth= query param. No className
            override: OnboardingFlow's own z-[200] has to clear the nominate
            modal's z-[100] when opened from the Favorites-tab CTA (#495).
            "z-50" here used to sink it under the modal via cn()'s
            last-class-wins. */}
        <OnboardingFlow
          email=""
          onComplete={() => { }}
        />
      </div>
    </>
  );
};

export default LandingLayout;
