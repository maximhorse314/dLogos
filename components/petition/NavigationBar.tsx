import React, { RefObject, useState, useEffect, useRef } from "react";
import { Petition } from "@/interfaces/petition";
import { getStickyHeaderHeight } from "./StickyHeader";

interface NavigationBarProps {
  petition: Petition;
  signatureCount: number;
  tldrRef: RefObject<HTMLDivElement | null>;
  whyThisMattersRef: RefObject<HTMLDivElement | null>;
  speakersRef: RefObject<HTMLElement | null>;
  whatPeopleSayRef: RefObject<HTMLHeadingElement | null>;
  scrollToSignatures: () => void;
  className?: string;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({
  petition,
  signatureCount,
  tldrRef,
  whyThisMattersRef,
  speakersRef,
  whatPeopleSayRef,
  scrollToSignatures,
  className = "",
}) => {
  // Keep track of which section is active
  const [activeSection, setActiveSection] = useState<string>("");
  // Store a ref to track if user clicked the Supporters button
  const supportersClickedRef = useRef<boolean>(false);
  // Create a ref for the supporters section
  const internalSupportersRef = useRef<HTMLElement | null>(null);

  // Find and set refs after component mounts
  useEffect(() => {
    // Find the supporters section by looking for headings that have "Supporters" text
    const findSupportersSection = () => {
      const headings = Array.from(document.querySelectorAll("h2"));
      for (const heading of headings) {
        if (heading.textContent?.includes("Supporters")) {
          return heading.closest("section") || heading.parentElement;
        }
      }
      return document.getElementById("supporters") || 
             document.querySelector("[ref=\"signaturesRef\"]");
    };
    
    internalSupportersRef.current = findSupportersSection() as HTMLElement | null;
  }, []);

  // Internal scroll functions that use the passed refs with offset
  const scrollToTldr = () => {
    if (tldrRef.current) {
      const yPosition = tldrRef.current.getBoundingClientRect().top + window.pageYOffset - getStickyHeaderHeight();
      window.scrollTo({ top: yPosition, behavior: "smooth" });
      setActiveSection("tldr");
      supportersClickedRef.current = false;
    }
  };

  const scrollToWhyThisMatters = () => {
    if (whyThisMattersRef.current) {
      const yPosition = whyThisMattersRef.current.getBoundingClientRect().top + window.pageYOffset - getStickyHeaderHeight();
      window.scrollTo({ top: yPosition, behavior: "smooth" });
      setActiveSection("why");
      supportersClickedRef.current = false;
    }
  };

  const scrollToSpeakers = () => {
    if (speakersRef.current) {
      const yPosition = speakersRef.current.getBoundingClientRect().top + window.pageYOffset - getStickyHeaderHeight();
      window.scrollTo({ top: yPosition, behavior: "smooth" });
      setActiveSection("speakers");
      supportersClickedRef.current = false;
    }
  };

  const scrollToWhatPeopleSay = () => {
    if (whatPeopleSayRef.current) {
      const yPosition = whatPeopleSayRef.current.getBoundingClientRect().top + window.pageYOffset - getStickyHeaderHeight();
      window.scrollTo({ top: yPosition, behavior: "smooth" });
      setActiveSection("say");
      supportersClickedRef.current = false;
    }
  };

  const handleScrollToSignatures = () => {
    scrollToSignatures();
    setActiveSection("supporters");
    supportersClickedRef.current = true;
    
    // Set a timeout to ensure the supporters section stays active for a reasonable amount of time
    setTimeout(() => {
      supportersClickedRef.current = false;
    }, 2000);
  };

  // Update active section based on scroll position
  useEffect(() => {
    const handleScroll = () => {
      // If supporters were just clicked, don't override the active section
      if (supportersClickedRef.current) {
        return;
      }
      
      const scrollPosition = window.scrollY + 150; // Offset for header
      const windowHeight = window.innerHeight;
      const documentHeight = document.documentElement.scrollHeight;
      
      // Check each section and see which one is closest to the top
      const sections = [
        { ref: tldrRef, id: "tldr" },
        { ref: whatPeopleSayRef, id: "say" },
        { ref: speakersRef, id: "speakers" },
        { ref: whyThisMattersRef, id: "why" },
      ];
      
      // First check for the Supporters heading or section
      const findSupportersSection = () => {
        const headings = Array.from(document.querySelectorAll("h2"));
        for (const heading of headings) {
          if (heading.textContent?.includes("Supporters")) {
            return heading.closest("section") || heading.parentElement;
          }
        }
        return document.querySelector("[data-testid=\"supporters-section\"]") || 
               document.getElementById("supporters");
      };
      
      const supportersElement = findSupportersSection() || internalSupportersRef.current;
                               
      if (supportersElement) {
        const supportersPosition = supportersElement.getBoundingClientRect().top + window.scrollY;
        if (scrollPosition >= supportersPosition - 100) {
          setActiveSection("supporters");
          return;
        }
      }
      
      // Tabs section at bottom - check if we're scrolled near the tabs
      const tabsElements = Array.from(document.querySelectorAll(".tabs, [role=\"tablist\"]"));
      if (tabsElements.length > 0) {
        const lastTabsElement = tabsElements[tabsElements.length - 1];
        const tabsPosition = lastTabsElement.getBoundingClientRect().top + window.scrollY;
        if (scrollPosition >= tabsPosition - 150) {
          setActiveSection("supporters");
          return;
        }
      }
      
      // Fallback: If near the bottom of the page, assume we're in the supporters section
      // This covers cases where we couldn't find the element by other means
      if (window.innerHeight + window.scrollY >= documentHeight - 400) {
        setActiveSection("supporters");
        return;
      }

      // Find the section that is currently in view
      let currentSection = null;
      
      for (const section of sections) {
        if (section.ref.current) {
          const sectionTop = section.ref.current.getBoundingClientRect().top + window.scrollY;
          if (scrollPosition >= sectionTop) {
            currentSection = section.id;
          }
        }
      }
      
      if (currentSection) {
        setActiveSection(currentSection);
      }
    };

    // Add event listener for scroll
    window.addEventListener("scroll", handleScroll);
    
    // Initial check
    handleScroll();

    // Clean up
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [tldrRef, speakersRef, whyThisMattersRef, whatPeopleSayRef]);

  return (
    <div className={`${className}`}>
      <div className="overflow-x-auto no-scrollbar">
        <div className="flex space-x-1 sm:space-x-3 md:space-x-4 min-w-max">
          <button 
            onClick={scrollToTldr} 
            className={`py-1 px-1 text-xs font-medium transition-all border-b 
              ${activeSection === "tldr" 
                ? "text-purple-700 dark:text-purple-300 border-purple-700 dark:border-purple-300" 
                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border-transparent hover:border-gray-900 dark:hover:border-white"
              }`}
          >
            TLDR
          </button>
          
          <button 
            onClick={scrollToWhatPeopleSay} 
            className={`py-1 px-1 text-xs font-medium transition-all border-b
              ${activeSection === "say" 
                ? "text-purple-700 dark:text-purple-300 border-purple-700 dark:border-purple-300" 
                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border-transparent hover:border-gray-900 dark:hover:border-white"
              }`}
          >
            <span className="hidden sm:inline">WHAT PEOPLE SAY</span>
            <span className="sm:hidden">SAYS</span>
            <span className="ml-1">({petition.media?.length || 0})</span>
          </button>
          <button 
            onClick={scrollToSpeakers} 
            className={`py-1 px-1 text-xs font-medium transition-all border-b
              ${activeSection === "speakers" 
                ? "text-purple-700 dark:text-purple-300 border-purple-700 dark:border-purple-300" 
                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border-transparent hover:border-gray-900 dark:hover:border-white"
              }`}
          >
            <span className="hidden sm:inline">SPEAKERS</span>
            <span className="sm:hidden">SPEAK</span>
            <span className="ml-1">({petition.speakers?.length || 0})</span>
          </button>
          <button 
            onClick={scrollToWhyThisMatters} 
            className={`py-1 px-1 text-xs font-medium transition-all border-b
              ${activeSection === "why" 
                ? "text-purple-700 dark:text-purple-300 border-purple-700 dark:border-purple-300" 
                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border-transparent hover:border-gray-900 dark:hover:border-white"
              }`}
          >
            <span className="hidden sm:inline">WHY THIS MATTERS</span>
            <span className="sm:hidden">WHY</span>
          </button>
          <button 
            onClick={handleScrollToSignatures} 
            className={`py-1 px-1 text-xs font-medium transition-all border-b
              ${activeSection === "supporters" 
                ? "text-purple-700 dark:text-purple-300 border-purple-700 dark:border-purple-300" 
                : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border-transparent hover:border-gray-900 dark:hover:border-white"
              }`}
          >
            <span className="hidden sm:inline">SUPPORTERS</span>
            <span className="sm:hidden">SIGN</span>
            <span className="ml-1">({signatureCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default NavigationBar; 