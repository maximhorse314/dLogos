import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/ui/use-toast";
import type { PetitionSignature } from "@/interfaces/petition";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { ApiResponse } from "@/types/api";

interface RecentSignersCarouselProps {
  petitionSlug: string;
  scrollToSignatures: () => void;
  scrollToSupporter?: (supporterId: string) => void;
  className?: string;
}

interface SignaturesPaginationResponse {
  signatures: PetitionSignature[];
  pagination: {
    total_count: number;
    total_pages: number;
    current_page: number;
    items_per_page: number;
  };
}

export function RecentSignersCarousel({ 
  petitionSlug, 
  scrollToSignatures, 
  scrollToSupporter,
  className = ""
}: RecentSignersCarouselProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const pauseTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [position, setPosition] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{
    signature: PetitionSignature | null;
    position: { x: number; y: number } | null;
  }>({
    signature: null,
    position: null
  });
  
  // Mobile state for current signature index
  const [currentMobileIndex, setCurrentMobileIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(false);

  const { data: signaturesData, error: signaturesError, isLoading: isLoadingSignatures } = 
    useSWR<ApiResponse<SignaturesPaginationResponse>>(
      `/api/v2/petitions/${petitionSlug}/signatures?with_comment=true`
    );

  const signatures = signaturesData?.data?.signatures || [];
  
  // Check if we're on mobile when component mounts
  useEffect(() => {
    if (typeof window !== "undefined") {
      const checkMobile = () => {
        setIsMobile(window.innerWidth < 768);
      };
      
      // Initial check
      checkMobile();
      
      // Listen for resize events
      window.addEventListener("resize", checkMobile);
      
      return () => {
        window.removeEventListener("resize", checkMobile);
      };
    }
  }, []);
  
  // Format relative time helper function
  const formatTimeAgo = (timestamp: string) => {
    const signedDate = new Date(timestamp);
    const now = new Date();
    const diffInMs = now.getTime() - signedDate.getTime();
    const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
    const diffInDays = Math.floor(diffInHours / 24);
    
    if (diffInHours < 1) {
      return "just now";
    } else if (diffInHours < 24) {
      return `${diffInHours}h ago`;
    } else {
      return `${diffInDays}d ago`;
    }
  };
  
  // If there are no public signatures, don't render anything
  const shouldRender = signatures.length > 0 && !signaturesError;

  // Determine if we need a "View all" button
  const hasMoreSignatures = signatures.filter(sig => sig.is_public).length > 20;
  const hasThreeOrFewerSignatures = signatures.length <= 3;
  
  // To prevent the carousel from appearing empty during the transition,
  // we duplicate the signatures to ensure there's always content visible
  const signatures1 = signatures;
  const signatures2 = hasThreeOrFewerSignatures || isMobile ? [] : signatures;
  const signatures3 = hasThreeOrFewerSignatures || isMobile ? [] : signatures;
  
  // Mobile cycler effect - automatically cycle through signatures on mobile
  useEffect(() => {
    if (!isMobile || !shouldRender || isPaused) return;
    
    const interval = setInterval(() => {
      setCurrentMobileIndex((prevIndex) => 
        prevIndex === signatures.length - 1 ? 0 : prevIndex + 1
      );
    }, 3000); // Change signature every 3 seconds
    
    return () => clearInterval(interval);
  }, [isMobile, signatures.length, shouldRender, isPaused]);
  
  // Animation effect for desktop
  useEffect(() => {
    // Don't animate on mobile
    if (isMobile) return;
    
    const container = containerRef.current;
    const inner = innerRef.current;
    
    // Don't animate if we have 3 or fewer signatures or other conditions
    if (!container || !inner || hasThreeOrFewerSignatures || !shouldRender) {
      return;
    }
    
    // Measure the width of the first item plus its margin to calculate scroll step
    let itemWidth = 0;
    if (inner.firstElementChild) {
      const firstItem = inner.firstElementChild as HTMLElement;
      // Get the computed style to account for margins
      const style = window.getComputedStyle(firstItem);
      // Width + margin-left + margin-right
      itemWidth = firstItem.offsetWidth + 
                 parseInt(style.marginLeft || "0", 10) + 
                 parseInt(style.marginRight || "0", 10);
    }
    
    if (itemWidth === 0) {
      // Fallback if we couldn't determine item width
      itemWidth = 100;
    }
    
    // Get total width of just the first set of items
    const singleSetWidth = itemWidth * signatures.length;
    
    // Get container width to know when items will become visible
    const containerWidth = container.offsetWidth;
    
    let animationId: number;
    let speed = 0.8; // pixels per frame - reduced by 20% from original 1.0
    
    // Calculate an appropriate speed based on number of items
    // Fewer items should move slower to avoid looking too fast
    if (signatures.length <= 5) {
      speed = 0.4; // reduced by 20% from original 0.5
    } else if (signatures.length <= 10) {
      speed = 0.6; // reduced by 20% from original 0.75
    }
    
    const animate = () => {
      if (isPaused) {
        animationId = requestAnimationFrame(animate);
        return;
      }
      
      // Update position
      setPosition(prevPosition => {
        // When the first set has completely scrolled past (meaning the second set is fully visible),
        // jump back to a position that creates the illusion of infinite scrolling
        if (prevPosition <= -singleSetWidth) {
          // Reset to beginning of second set, which visually looks the same as first set
          return prevPosition + singleSetWidth;
        }
        return prevPosition - speed;
      });
      
      animationId = requestAnimationFrame(animate);
    };
    
    // Start animation
    animationId = requestAnimationFrame(animate);
    
    // Clean up
    return () => {
      cancelAnimationFrame(animationId);
    };
  }, [signatures.length, isPaused, hasThreeOrFewerSignatures, shouldRender, isMobile]);
  
  // Clean up timeout on unmount
  useEffect(() => {
    return () => {
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
      }
    };
  }, []);
  
  // Create signature items for desktop
  const renderSignatureItem = (signature: PetitionSignature, index: number, setIndex: number) => {
    const timeAgo = formatTimeAgo(signature.created_at);
    const uniqueKey = `sig-${setIndex}-${index}`;
    
    const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
      // Clear any existing timeout
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
        pauseTimeoutRef.current = null;
      }
      
      setIsPaused(true);
      
      // Get position for tooltip
      const rect = e.currentTarget.getBoundingClientRect();
      setHoverInfo({
        signature,
        position: {
          x: rect.left + rect.width / 2,
          y: rect.top
        }
      });
    };
    
    const handleMouseLeave = () => {
      // Set a delay before resuming animation
      pauseTimeoutRef.current = setTimeout(() => {
        setIsPaused(false);
        setHoverInfo({
          signature: null,
          position: null
        });
      }, 100); // Shorter delay
    };
    
    // First item in the first set should have no left margin
    const isFirstItem = index === 0 && setIndex === 0;
    
    return (
      <div 
        key={uniqueKey} 
        className="relative"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        {/* Signature pill */}
        <div 
          className={`flex-shrink-0 h-8 md:h-9 bg-purple-100 dark:bg-purple-900/30 backdrop-blur-sm text-purple-900 dark:text-purple-100 px-3 rounded-full flex items-center shadow-sm hover:shadow-md transition-all cursor-pointer ${isFirstItem ? "ml-0 mr-2" : "mx-2"}`}
          onClick={() => {
            // Show comment in modal/dialog for mobile
            if (typeof window !== "undefined" && window.innerWidth < 768) {
              toast({
                title: signature.display_name || "Anonymous",
                description: signature.comment || "No comment provided",
                duration: 5000,
              });
            }
          }}
        >
          <span className="text-xs font-medium truncate max-w-[100px] md:max-w-[120px]">
            {signature.display_name || "Anonymous"}
          </span>
          <span className="mx-1.5 opacity-50">•</span>
          <span className="text-xs opacity-75 whitespace-nowrap">{timeAgo}</span>
        </div>
      </div>
    );
  };
  
  // Create single signature item for mobile
  const renderMobileSignatureItem = (signature: PetitionSignature) => {
    const timeAgo = formatTimeAgo(signature.created_at);
    
    return (
      <div 
        className="flex-shrink-0 h-8 bg-purple-100 dark:bg-purple-900/30 backdrop-blur-sm text-purple-900 dark:text-purple-100 px-3 rounded-full flex items-center shadow-sm cursor-pointer mx-1 animate-fade-in"
        onClick={() => {
          toast({
            title: signature.display_name || "Anonymous",
            description: signature.comment || "No comment provided",
            duration: 5000,
          });
        }}
      >
        <span className="text-xs font-medium truncate max-w-[100px]">
          {signature.display_name || "Anonymous"}
        </span>
        <span className="mx-1.5 opacity-50">•</span>
        <span className="text-xs opacity-75 whitespace-nowrap">{timeAgo}</span>
      </div>
    );
  };

  // Handle tooltip click
  const handleTooltipClick = () => {
    if (hoverInfo.signature && scrollToSupporter) {
      // First, scroll to signatures section
      scrollToSignatures();
      
      // Then scroll to the specific supporter
      setTimeout(() => {
        scrollToSupporter(hoverInfo.signature?.signer_id || "");
      }, 500); // Give time for the first scroll to complete
      
      // Clear tooltip
      if (pauseTimeoutRef.current) {
        clearTimeout(pauseTimeoutRef.current);
      }
      setIsPaused(false);
      setHoverInfo({
        signature: null,
        position: null
      });
    }
  };

  // Handle tooltip hover
  const handleTooltipMouseEnter = () => {
    // Clear any existing timeout to prevent the tooltip from disappearing
    if (pauseTimeoutRef.current) {
      clearTimeout(pauseTimeoutRef.current);
      pauseTimeoutRef.current = null;
    }
    setIsPaused(true);
  };
  
  const handleTooltipMouseLeave = () => {
    // Set a delay before resuming animation
    pauseTimeoutRef.current = setTimeout(() => {
      setIsPaused(false);
      setHoverInfo({
        signature: null,
        position: null
      });
    }, 100); // Shorter delay
  };
  
  if (isLoadingSignatures) {
    return (
      <div className={`relative w-full max-w-3xl mx-auto mb-6 ${className}`}>
        <div className="flex h-9 items-center justify-center py-2 space-x-2">
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse"></div>
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse delay-150"></div>
          <div className="h-3 w-3 bg-purple-300 dark:bg-purple-700 rounded-full animate-pulse delay-300"></div>
        </div>
      </div>
    );
  }
  
  if (signaturesError) {
    return (
      <div className={`relative w-full max-w-3xl mx-auto mb-6 ${className}`}>
        <div className="flex h-9 items-center justify-center py-2">
          <div className="flex items-center text-red-500 dark:text-red-400 text-sm">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
            Failed to load recent supporters
          </div>
        </div>
      </div>
    );
  }
  
  if (!shouldRender) {
    return null;
  }
  
  return (
    <div className={`relative w-full max-w-3xl mx-auto mb-6 ${className}`}>
      <div 
        ref={containerRef}
        className="relative overflow-hidden"
      >
        {/* Mobile view - single signature cycling */}
        {isMobile && (
          <div className="flex justify-end py-2">
            {signatures.length > 0 && renderMobileSignatureItem(signatures[currentMobileIndex])}
          </div>
        )}
        
        {/* Desktop view - scrolling carousel */}
        {!isMobile && (
          <div className="relative">
            {/* Left fade gradient - narrower with positioning offset */}
            <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-white dark:from-gray-950 to-transparent z-10"></div>
            
            <div 
              ref={innerRef}
              className="flex py-2 justify-start"
              style={{ 
                transform: hasThreeOrFewerSignatures ? "none" : `translateX(${position}px)`,
                transition: "transform 0.1s linear",
                willChange: hasThreeOrFewerSignatures ? "auto" : "transform",
                paddingLeft: "0px",
                paddingRight: "40px"
              }}
            >
              {signatures1.map((sig, idx) => renderSignatureItem(sig, idx, 0))}
              {signatures2.map((sig, idx) => renderSignatureItem(sig, idx, 1))}
              {signatures3.map((sig, idx) => renderSignatureItem(sig, idx, 2))}
              
              {/* View all button */}
              {hasMoreSignatures && (
                <div 
                  className="flex-shrink-0 h-8 md:h-9 bg-purple-200 dark:bg-purple-800/30 backdrop-blur-sm text-purple-900 dark:text-purple-100 px-3 rounded-full flex items-center shadow-sm cursor-pointer mx-1"
                  onClick={scrollToSignatures}
                >
                  <span className="text-xs font-medium">View all</span>
                  <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-1.5">
                    <polyline points="9 18 15 12 9 6"></polyline>
                  </svg>
                </div>
              )}
            </div>
            
            {/* Right fade gradient */}
            <div className="absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l from-white dark:from-gray-950 to-transparent z-10"></div>
          </div>
        )}
      </div>
      
      {/* Use React Portal to render tooltip directly to document body */}
      {!isMobile && hoverInfo.signature && hoverInfo.position && typeof document !== "undefined" && createPortal(
        <div
          className="fixed z-[9999]"
          style={{
            top: hoverInfo.position.y - 10 + "px",
            left: hoverInfo.position.x + "px",
            transform: "translate(-50%, -100%)",
            pointerEvents: "auto",
          }}
          onMouseEnter={handleTooltipMouseEnter}
          onMouseLeave={handleTooltipMouseLeave}
        >
          <div 
            className="relative bg-white dark:bg-gray-900 rounded-lg shadow-xl p-3 max-w-[250px] min-w-[180px] w-max border border-purple-200 dark:border-purple-800 transition-shadow hover:shadow-2xl mb-3" 
            onClick={handleTooltipClick}
            style={{ cursor: scrollToSupporter ? "pointer" : "default" }}
          >
            <div className="space-y-2">
              <p className="font-medium text-sm text-gray-900 dark:text-gray-100">
                {hoverInfo.signature.display_name || "Anonymous"}
              </p>
              {hoverInfo.signature.comment ? (
                <p className="text-xs text-gray-600 dark:text-gray-400 italic">&ldquo;{hoverInfo.signature.comment}&rdquo;</p>
              ) : (
                <p className="text-xs text-gray-600 dark:text-gray-400">No comment provided</p>
              )}
              <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                {new Date(hoverInfo.signature.created_at).toLocaleDateString()} 
                {/* {hoverInfo.signature.amount > 0 && ` • Pledged $${hoverInfo.signature.amount}`} */}
              </p>
              
              {scrollToSupporter && (
                <div className="mt-2 pt-2 border-t border-purple-100 dark:border-purple-800/50">
                  <p className="text-xs text-purple-600 dark:text-purple-400 flex items-center justify-center hover:text-purple-700 dark:hover:text-purple-300 transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5">
                      <polyline points="6 9 12 15 18 9"></polyline>
                    </svg>
                    View
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
} 
