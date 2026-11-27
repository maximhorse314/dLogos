import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Plus, Mic } from "lucide-react";
import Link from "next/link";
import { ClientOnly } from "@/components/common/ClientOnly";

interface NominateAnotherCTAProps {
  currentPodcastSlug: string;
  currentPodcastName: string;
  className?: string;
}

export function NominateAnotherCTA({ 
  currentPodcastSlug, 
  currentPodcastName, 
  className = "" 
}: NominateAnotherCTAProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [userEngaged, setUserEngaged] = useState(false);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => {
    setIsClient(true);
    
    const handleScroll = () => {
      const scrollPercentage = (window.scrollY / (document.documentElement.scrollHeight - window.innerHeight)) * 100;
      
      // Show after 75% scroll or if user has engaged
      if (scrollPercentage > 75 || userEngaged) {
        setIsVisible(true);
      }
    };

    // Listen for scroll events
    window.addEventListener("scroll", handleScroll);

    // Listen for engagement events (support/share actions)
    const handleEngagement = () => {
      setUserEngaged(true);
      setIsVisible(true);
    };

    // Add event listeners for engagement
    document.addEventListener("user-supported", handleEngagement);
    document.addEventListener("user-shared", handleEngagement);

    // Initial check
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("user-supported", handleEngagement);
      document.removeEventListener("user-shared", handleEngagement);
    };
  }, [userEngaged]);

  // Don't render until client-side to avoid hydration issues
  if (!isClient || !isVisible) {
    return null;
  }

  const nominateUrl = `/podcasts/${currentPodcastSlug}?action=nominate`;

  return (
    <ClientOnly>
      {/* Desktop Version - Inline at bottom */}
      <div className={`hidden lg:block ${className}`}>
        <div className="bg-gradient-to-r from-orange-50 to-red-50 dark:from-orange-950/20 dark:to-red-950/20 border border-orange-200 dark:border-orange-800 rounded-xl p-8 text-center">
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-16 h-16 bg-orange-100 dark:bg-orange-900 rounded-full flex items-center justify-center mx-auto">
              <Mic className="w-8 h-8 text-orange-600 dark:text-orange-400" />
            </div>
            
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">
              Keep the momentum going!
            </h3>
            
            <p className="text-gray-600 dark:text-gray-300">
              Have another dream guest in mind for <span className="font-semibold">{currentPodcastName}</span>? 
              Or want to nominate someone for a different podcast?
            </p>
            
            <Link href={nominateUrl}>
              <Button size="lg" className="bg-orange-600 hover:bg-orange-700 text-white px-8">
                <Plus className="w-5 h-5 mr-2" />
                Nominate another guest
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* Mobile Version - Sticky bottom */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 shadow-lg p-4">
        <Link href={nominateUrl}>
          <Button className="w-full bg-orange-600 hover:bg-orange-700 text-white py-3 text-lg font-medium">
            <Plus className="w-5 h-5 mr-2" />
            Nominate another guest
          </Button>
        </Link>
      </div>

      {/* Mobile padding to prevent content overlap */}
      <div className="lg:hidden h-20" />
    </ClientOnly>
  );
}

// Utility functions to trigger the CTA
export const triggerCTAFromEngagement = () => {
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("user-supported"));
  }
};

export const triggerCTAFromShare = () => {
  if (typeof document !== "undefined") {
    document.dispatchEvent(new CustomEvent("user-shared"));
  }
};
