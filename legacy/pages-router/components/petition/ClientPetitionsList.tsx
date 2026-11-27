"use client";

import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { ReloadIcon, CheckIcon } from "@radix-ui/react-icons";
import { Petition, PetitionSpeaker } from "@/interfaces/petition";
import { captureEvent } from "@/utils/analytics";
import { useAuthState } from "@/hooks/useAuthState";
import { isWhitelistedEmail, formatCurrency } from "@/utils/utils";
import { PetitionRequestModal } from "@/components/petition/PetitionRequestModal";
import { SpeakerCardDialog } from "@/components/petition/SpeakerCardDialog";
import { ShareDialog } from "@/components/ShareDialog";
import { useSignatureData } from "@/hooks/useSignatureData";
import { useSignPetition } from "@/hooks/useSignPetition";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { frontendAuthService } from "@/services/frontendAuthService";
import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { X, Search } from "lucide-react";
import { loadTopics as fetchTopics } from "@/legacy/pages-router/lib/load-topics";
import { createPortal } from "react-dom";

function PetitionSignButton({ petition, userSignedIn }: { petition: Petition, userSignedIn: boolean }) {
  const router = useRouter();
  const { hasSigned, isLoading } = useSignatureData(petition.slug);
  const { handleSign, isSigning, error: signError } = useSignPetition({
    petitionSlug: petition.slug,
    petitionTitle: petition.title,
  });

  const handleSignButtonClick = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await handleSign(e);
    
    // Redirect to pledge page if petition is in crowdfunding status
    if (petition.status === "crowdfunding") {
      router.push(`/petitions/${petition.slug}/pledge`);
    } else {
      router.push(`/petitions/${petition.slug}/comment`);
    }
  };
  
  // Victory badge for specific petition (hardcoded slug check - update this slug as needed)
  if (petition.slug === "the-future-of-books-belongs-to-readers") {
    return (
      <Button 
        className="flex-1 bg-green-600 hover:bg-green-600 text-white text-sm font-medium flex items-center justify-center cursor-default"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M5 16L3 5L8.5 10L12 4L15.5 10L21 5L19 16H5M19 19C19 19.6 18.6 20 18 20H6C5.4 20 5 19.6 5 19V18H19V19Z" />
        </svg>
        Victory
      </Button>
    );
  }

  if (hasSigned) {
    return (
      <Button
        className="flex-1 bg-muted text-muted-foreground hover:bg-muted/90 cursor-default"
        disabled
      >
        <CheckIcon className="h-4 w-4 text-green-500" />
        Signed
      </Button>
    );
  }

  if (userSignedIn) {
    return (
      <>
        {signError && <p className="text-destructive text-sm">{signError}</p>}
        <Button
          className="flex-1 bg-primary hover:bg-primary/90"
          onClick={handleSignButtonClick}
          disabled={isSigning}
        >
          {isSigning ? "Signing..." : "Sign"}
        </Button>
      </>
    );
  }

  return (
    <Button
      className="flex-1 bg-primary hover:bg-primary/90"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        captureEvent("petition_v1:sign_button_click", { petition_slug: petition.slug });
        window.location.href = `/petitions/${petition.slug}?sign=focusOnField`;
      }}
    >
      Sign
    </Button>
  );
}

interface ClientPetitionsListProps {
  topTopics?: string[];
}

export default function ClientPetitionsList({ topTopics = [] }: ClientPetitionsListProps) {
  const { userSignedIn, userInfo } = useAuthState();
  // Non-null assertion, not a real null-safety pass: `useSearchParams()` is typed
  // `URLSearchParams | null` once an `app/` directory exists, which breaks this
  // Pages-Router component's typecheck even though the value is never null at
  // runtime here. This component is deprecated — the fix is scoped to "keeps
  // `tsc` green", nothing more.
  const searchParams = useSearchParams()!;
  const pathname = usePathname();
  
  // State for speaker dialog
  const [selectedSpeaker, setSelectedSpeaker] = useState<PetitionSpeaker | null>(null);
  const [selectedSpeakerIndex, setSelectedSpeakerIndex] = useState(0);
  const [speakersForDialog, setSpeakersForDialog] = useState<PetitionSpeaker[]>([]);
  const [speakerDialogOpen, setSpeakerDialogOpen] = useState(false);
  const [activeTopicDropdown, setActiveTopicDropdown] = useState<string | null>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  // S-TODO: check if these are needed
  const [showAuthFlow, setShowAuthFlow] = useState(false);
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  const [selectedTopTopics, setSelectedTopTopics] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchAddedTopics, setSearchAddedTopics] = useState<string[]>([]);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [matchedTopics, setMatchedTopics] = useState<string[]>([]);
  const [isLoadingTopics, setIsLoadingTopics] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Add ref for adjusting descriptions based on title height
  const petitionCardsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const topicsParam = searchParams.get("topics");
    if (topicsParam) {
      const topicsList = topicsParam.split(",").map(topic => topic.trim());
      
      const _selectedTopTopics: string[] = [];
      const _searchAddedTopics: string[] = [];
      
      topicsList.forEach(topic => {
        if (topTopics.includes(topic)) {
          _selectedTopTopics.push(topic);
        } else {
          _searchAddedTopics.push(topic);
        }
      });
      
      setSelectedTopTopics(_selectedTopTopics);
      setSearchAddedTopics(_searchAddedTopics);
    }
  }, [searchParams, topTopics]);

  const apiUrl = useMemo(() => {
    const allTopics = [...selectedTopTopics, ...searchAddedTopics];
    return allTopics.length > 0
      ? `/api/v2/petitions?topics=${encodeURIComponent(allTopics.join(","))}`
      : "/api/v2/petitions";
  }, [selectedTopTopics, searchAddedTopics]);

  const { data, mutate, isLoading } = useSWR(
    apiUrl,
    null,
    {
      revalidateOnMount: true,
      dedupingInterval: 10000, // 10 seconds
    }
  );  

  const _selectTopic = (topic: string) => {
    if (topTopics.includes(topic)) {
      setSelectedTopTopics(prev => {
        const newTopics = prev.includes(topic) ? prev : [...prev, topic];
        updateUrlTopics([...newTopics, ...searchAddedTopics]);
        return newTopics;
      });
    } else {
      setSearchAddedTopics(prev => {
        const newTopics = prev.includes(topic) ? prev : [...prev, topic];
        updateUrlTopics([...selectedTopTopics, ...newTopics]);
        return newTopics;
      });
    }
  };

  // Check if user email is whitelisted
  const isEmailWhitelisted = userInfo?.email ? isWhitelistedEmail(userInfo.email) : false;

  useEffect(() => {
    const handleVerifyAccount = async () => {
      const verifyAccount = searchParams.get("verify_account");

      if (verifyAccount === "true") {
        if (!userSignedIn) {
          setShowAuthFlow(true);
        } else {
          const { data } = await frontendAuthService.getSession();
          if (!data.session) {
            setShowAuthDialog(true);
          }
        }
      }
    };

    handleVerifyAccount();
  }, [searchParams, userSignedIn]);

  // We're tracking this with petition_v1:page_view in the parent component
  /* useEffect(() => {
    // Track the event with our safe analytics function
    captureEvent("petition_v1:all_petitions_view");
  }, []); */

  // Track new petition button click
  const handleNewPetitionClick = () => {
    captureEvent("petition_v1:create_button_click");
  };

  // Handle speaker click to open dialog
  const handleSpeakerClick = (speaker: PetitionSpeaker, allSpeakers: PetitionSpeaker[], index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedSpeaker(speaker);
    setSpeakersForDialog(allSpeakers);
    setSelectedSpeakerIndex(index);
    setSpeakerDialogOpen(true);
  };

  // Update banner button with proper functionality based on user state
  useEffect(() => {
    const bannerButton = document.getElementById("banner-petition-button");
    if (!bannerButton) return;

    // Handle banner button click
    const handleBannerClick = () => {
      handleNewPetitionClick();
      if (userSignedIn && isEmailWhitelisted) {
        window.location.href = "/petitions/new";
      }
    };

    bannerButton.addEventListener("click", handleBannerClick);

    // Replace button with Link or PetitionRequestModal if needed
    if (userSignedIn && isEmailWhitelisted) {
      bannerButton.onclick = () => {
        handleNewPetitionClick();
        window.location.href = "/petitions/new";
      };
    } else {
      bannerButton.onclick = (e) => {
        e.preventDefault();
        // Open modal by finding and clicking the hidden trigger
        const modalTrigger = document.getElementById("petition-request-modal-trigger");
        if (modalTrigger) {
          modalTrigger.click();
        }
      };
    }

    return () => {
      bannerButton.removeEventListener("click", handleBannerClick);
    };
  }, [userSignedIn, isEmailWhitelisted]);

  const petitions: Petition[] = data?.success ? data.data : [];

  // Focus search input when expanded
  useEffect(() => {
    if (isSearchExpanded && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isSearchExpanded]);

  // Handle topic selection
  const toggleSelectedTopic = (topic: string) => {
    setSelectedTopTopics(prev => {
      const isSelected = prev.includes(topic);
      const newTopics = isSelected ? prev.filter(t => t !== topic) : [...prev, topic];
      
      // Update URL without full navigation
      updateUrlTopics([...newTopics, ...searchAddedTopics]);
      
      return newTopics;
    });
  };

  // Handle topic selection
  const toggleSearchAddedTopic = (topic: string) => {
    setSearchAddedTopics(prev => {
      const isSelected = prev.includes(topic);
      const newTopics = isSelected ? prev.filter(t => t !== topic) : [...prev, topic];
      
      // Update URL without full navigation
      updateUrlTopics([...selectedTopTopics, ...newTopics]);
      
      return newTopics;
    });
  };

  const handleTopicSelectionInPetition = (topic: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    
    _selectTopic(topic);
    
    // Close dropdown if needed
    setActiveTopicDropdown(null);
  };

  // Clear all selected topics
  const clearTopics = () => {
    setSelectedTopTopics([]);
    setSearchAddedTopics([]);
    
    // Update URL without full navigation
    updateUrlTopics([]);
  };

  // Helper functions for handling the dropdown
  const handleCloseDropdown = () => {
    // Clear any existing timeout
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
    }
    
    // Set a new timeout to close the dropdown after a delay
    closeTimeoutRef.current = setTimeout(() => {
      setActiveTopicDropdown(null);
      closeTimeoutRef.current = null;
    }, 500); // 500ms delay before closing
  };

  const handleKeepDropdownOpen = () => {
    // Clear the timeout if user moved back to dropdown
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  // Add this effect to check for updates from localStorage
  useEffect(() => {
    // Check if we have a petition update flag in localStorage
    const wasUpdated = localStorage.getItem("petitionUpdated") === "true";

    if (wasUpdated) {
      // Clear the flags immediately to prevent repeated refreshes
      localStorage.removeItem("petitionUpdated");
      const updatedPetitionId = localStorage.getItem("lastUpdatedPetitionId");
      localStorage.removeItem("lastUpdatedPetitionId");

      // Force refresh of the petitions list
      mutate("/api/v2/petitions");

    }
  }, []);

  // Add this effect to adjust description based on title height
  useEffect(() => {
    if (!petitionCardsRef.current) return;

    // Wait a small amount of time for the rendering to complete
    const timer = setTimeout(() => {
      if (!petitionCardsRef.current) return;
      const titleElements = petitionCardsRef.current.querySelectorAll("h3.line-clamp-3");
      titleElements.forEach(title => {
        // Find the CardContent that contains our description
        const cardHeader = title.closest("[class*=\"CardHeader\"]") || title.parentElement;
        if (!cardHeader) return;

        const cardContent = cardHeader.nextElementSibling;
        if (!cardContent) return;

        const hookEl = cardContent.querySelector(".js-description") as HTMLElement;
        if (!hookEl) return;

        // Check if title is using all 3 lines
        const titleStyles = window.getComputedStyle(title as HTMLElement);
        const titleLineHeight = parseFloat(titleStyles.lineHeight);
        const titleHeight = (title as HTMLElement).offsetHeight;

        if (titleHeight > titleLineHeight * 2.5) {
          // If title is using 3 lines, reduce hook to 2 lines
          hookEl.classList.remove("line-clamp-3");
          hookEl.classList.add("line-clamp-2");
        } else {
          // Otherwise, allow full 3 lines for hook
          hookEl.classList.remove("line-clamp-2");
          hookEl.classList.add("line-clamp-3");
        }
      });
    }, 100); // Short delay for DOM to render completely

    return () => clearTimeout(timer);
  }, [petitions]);

  const loadTopics = useCallback(async (term: string) => {
    if (!term.trim()) {
      setMatchedTopics([]);
      return;
    }

    setIsLoadingTopics(true);
    try {
      const topics = await fetchTopics(undefined, term.trim());
      
      // Filter out already selected topics
      const filteredTopics = topics.filter((topic: string) => 
        !selectedTopTopics.includes(topic) && 
        !searchAddedTopics.includes(topic)
      );
      setMatchedTopics(filteredTopics);
    } catch (error) {
      setMatchedTopics([]);
    } finally {
      setIsLoadingTopics(false);
    }
  }, [selectedTopTopics, searchAddedTopics]);

  useEffect(() => {
    // Clear previous timer
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (searchTerm.trim().length === 0) {
      setMatchedTopics([]);
      return;
    }
        
    // Set new timer
    debounceTimerRef.current = setTimeout(() => {
      loadTopics(searchTerm);
    }, 300); // 300ms debounce time

    // Cleanup function
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchTerm, loadTopics]);

  const selectSuggestedTopic = (topic: string) => {
    _selectTopic(topic);
    setSearchTerm("");
    setMatchedTopics([]);
  };

  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0 });
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Update the dropdown position when search expands and when scrolling
  useEffect(() => {
    function updateDropdownPosition() {
      if (isSearchExpanded && searchContainerRef.current) {
        const rect = searchContainerRef.current.getBoundingClientRect();
        setDropdownPosition({
          top: rect.bottom + window.scrollY,
          left: rect.left + window.scrollX,
          width: rect.width
        });
      }
    }

    // Initial position
    updateDropdownPosition();
    
    // Add scroll listener
    window.addEventListener("scroll", updateDropdownPosition, true);
    
    // Cleanup
    return () => {
      window.removeEventListener("scroll", updateDropdownPosition, true);
    };
  }, [isSearchExpanded, searchTerm]);

  // Add a function to reorder topics so selected ones appear first
  const getOrderedTopics = (topics: string[]) => {
    if (!topics || topics.length === 0) return [];
    
    // Create a new array to avoid mutating the original
    return [...topics].sort((a, b) => {
      const aSelected = selectedTopTopics.includes(a) || searchAddedTopics.includes(a);
      const bSelected = selectedTopTopics.includes(b) || searchAddedTopics.includes(b);
      
      if (aSelected && !bSelected) return -1; // a comes first
      if (!aSelected && bSelected) return 1;  // b comes first
      return 0; // Keep original order if both selected or both not selected
    });
  };

  const orderedTopicsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    petitions.forEach(petition => {
      if (petition.topics && petition.topics.length > 0) {
        map.set(petition.slug, getOrderedTopics(petition.topics));
      }
    });
    return map;
  }, [petitions, selectedTopTopics, searchAddedTopics]);

  // Add a helper function to update URL without triggering re-renders
  const updateUrlTopics = (topics: string[]) => {
    const params = new URLSearchParams(searchParams.toString());
    
    if (topics.length > 0) {
      params.set("topics", topics.join(","));
    } else {
      params.delete("topics");
    }
    
    const newUrl = `${pathname}${params.toString() ? `?${params.toString()}` : ""}`;
    window.history.replaceState({}, "", newUrl);
  };

  return (
    <>
      {showAuthFlow && <AuthenticationFlow onComplete={() => setShowAuthFlow(false)} open={true} trigger={<></>} />}
      {showAuthDialog && <AuthenticationDialog open={true} onOpenChange={(open) => setShowAuthDialog(open)} onComplete={() => setShowAuthDialog(false)} />}

      {/* Topics filtering section */}
      {topTopics && topTopics.length > 0 && (
        <section className="mb-8">
          <div className="flex flex-col gap-4">
            <div className="flex gap-2.5 items-center overflow-x-auto pb-2 px-2 md:px-4 no-scrollbar hide-scrollbar md:justify-center" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
              {/* Clear All button - styled like the search icon */}
              <div className="inline-block mr-1 relative shrink-0" style={{ width: "38px", height: "38px" }}>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={clearTopics}
                  className={`h-[38px] w-[38px] p-0 flex items-center justify-center bg-gray-800 dark:bg-inherit hover:bg-gray-700 dark:hover:bg-gray-700 ${selectedTopTopics.length > 0 || searchAddedTopics.length > 0 ? "opacity-100" : "opacity-0 pointer-events-none"}`}
                >
                  <X size={16} className="text-white dark:text-white" />
                </Button>
              </div>

              {/* Predefined Topics - added shrink-0 to prevent shrinking */}
              {topTopics.map((topic, index) => (
                <Badge
                  key={`predefined-${index}`}
                  variant={selectedTopTopics.includes(topic) ? "default" : "secondary"}
                  className="px-4 py-2 cursor-pointer transition-colors text-base shrink-0"
                  onClick={() => toggleSelectedTopic(topic)}
                >
                  {topic}
                </Badge>
              ))}

              {/* Custom Search-Added Topics - added shrink-0 to prevent shrinking */}
              {searchAddedTopics.map((topic, index) => (
                <Badge
                  key={`search-${index}`}
                  variant="default"
                  className="px-4 py-2 cursor-pointer transition-colors text-base shrink-0"
                  onClick={() => toggleSearchAddedTopic(topic)}
                >
                  {topic}
                </Badge>
              ))}

              {/* Search for custom topic - fixed width container to prevent layout shifts */}
              <div className="inline-block ml-1 relative shrink-0" style={{ width: "38px", height: "38px" }}>
                {/* Persistent search icon that stays in the same position */}
                <div className="absolute top-0 left-0 w-[38px] h-[38px] flex items-center justify-center z-30 pointer-events-none">
                  <Search size={16} className="text-foreground" />
                </div>

                {/* Clickable area when not expanded */}
                {!isSearchExpanded && (
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => setIsSearchExpanded(true)}
                    className="h-[38px] w-[38px] p-0 absolute top-0 left-0 z-20"
                  >
                    <span className="opacity-0">
                      <Search size={16} />
                    </span>
                  </Button>
                )}

                {/* Expanded search form */}
                {isSearchExpanded && (
                  <div className="absolute top-0 left-0 z-[9999]" style={{ width: "260px" }}>
                    <form className="flex items-center">
                      <div className="relative flex-grow" ref={searchContainerRef}>
                        <Input
                          ref={searchInputRef}
                          type="text"
                          placeholder="Search topics"
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="pl-10 pr-8 h-[38px] text-base w-[220px] border-purple-500"
                          autoFocus
                        />
                        {/* Hide this search icon since we have the persistent one */}
                        <span className="opacity-0 absolute left-2 top-1/2 -translate-y-1/2 h-6 w-6 p-0 flex items-center justify-center pointer-events-none">
                          <Search size={16} className="text-b" />
                        </span>
                        <Button
                          type="submit"
                          size="icon"
                          variant="ghost"
                          className="absolute right-1 top-1/2 -translate-y-1/2 h-6 w-6 p-0"
                        >
                        </Button>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        onClick={() => {
                          setIsSearchExpanded(false);
                          setSearchTerm("");
                          setMatchedTopics([]);
                        }}
                        className="ml-2 h-[38px] w-[38px] p-0"
                      >
                        <X size={16} />
                      </Button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Add CSS to hide scrollbar while keeping functionality */}
          <style jsx>{`
            /* Hide scrollbar for Chrome, Safari and Opera */
            .no-scrollbar::-webkit-scrollbar {
              display: none;
            }
            
            /* Hide scrollbar for IE, Edge and Firefox */
            .hide-scrollbar {
              -ms-overflow-style: none;  /* IE and Edge */
              scrollbar-width: none;  /* Firefox */
            }
          `}</style>
        </section>
      )}

      {/* Render dropdown in portal at root level */}
      {isSearchExpanded && typeof document !== "undefined" && createPortal(
        <>
          {/* Topic suggestions dropdown with absolute positioning */}
          {matchedTopics.length > 0 && (
            <div 
              className="absolute bg-white dark:bg-black border-2 border-purple-500 rounded-md shadow-xl z-[9999] overflow-y-auto"
              style={{
                top: `${dropdownPosition.top}px`,
                left: `${dropdownPosition.left}px`,
                width: `${dropdownPosition.width}px`,
                maxHeight: "200px"
              }}
            >
              <ul className="py-1">
                {matchedTopics.map((topic, index) => (
                  <li 
                    key={index}
                    className="px-3 py-2 hover:bg-purple-100 dark:hover:bg-purple-900 cursor-pointer text-sm font-medium"
                    onClick={() => {
                      selectSuggestedTopic(topic);
                    }}
                  >
                    {topic}
                  </li>
                ))}
              </ul>
            </div>
          )}
          
          {/* Loading indicator with absolute positioning */}
          {isLoadingTopics && searchTerm.trim().length > 0 && !matchedTopics.length && (
            <div 
              className="absolute bg-white dark:bg-gray-800 border-2 border-purple-500 rounded-md shadow-xl z-[9999] p-2 text-center"
              style={{
                top: `${dropdownPosition.top}px`,
                left: `${dropdownPosition.left}px`,
                width: `${dropdownPosition.width}px`
              }}
            >
              <span className="text-sm text-purple-500 font-medium">Loading topics...</span>
            </div>
          )}
          
          {/* No topics found message */}
          {!isLoadingTopics && searchTerm.trim().length > 0 && !matchedTopics.length && (
            <div 
              className="absolute bg-white dark:bg-black border-2 border-purple-500 rounded-md shadow-xl z-[9999] p-3 text-center"
              style={{
                top: `${dropdownPosition.top}px`,
                left: `${dropdownPosition.left}px`,
                width: `${dropdownPosition.width}px`
              }}
            >
              <span className="text-sm text-muted-foreground">No topics found</span>
            </div>
          )}
        </>,
        document.body
      )}

      {/* Header showing filtered petitions count */}
      <div className="flex justify-between items-center mb-6 px-2 md:px-4">
        <h2 className="text-3xl font-bold">
          {selectedTopTopics.length > 0 || searchAddedTopics.length > 0
            ? `Active Petitions in ${[...selectedTopTopics, ...searchAddedTopics].join(", ")}`
            : "Active Petitions"}
        </h2>
      </div>

      {/* Hidden modal trigger for banner button to use */}
      <div className="hidden">
        <PetitionRequestModal
          trigger={
            <Button
              id="petition-request-modal-trigger"
              onClick={handleNewPetitionClick}
              className="hidden"
            >
              Hidden Trigger
            </Button>
          }
        />
      </div>

      {petitions.length === 0 ? (
        <div className="text-center py-16 bg-card rounded-lg border border-border px-2 md:px-4">
          <h3 className="text-xl text-muted-foreground mb-4">No active petitions yet</h3>
          <p className="text-muted-foreground mb-6">Be the first to start a conversation that matters!</p>
          {userSignedIn && (
            isEmailWhitelisted ? (
              <Link href="/petitions/new" onClick={handleNewPetitionClick}>
                <Button className="w-full">
                  Start a Petition
                </Button>
              </Link>
            ) : (
              <PetitionRequestModal
                trigger={
                  <Button onClick={handleNewPetitionClick}>
                    Start a Petition
                  </Button>
                }
              />
            )
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 px-2 md:px-4" ref={petitionCardsRef}>
          {petitions.map((petition: Petition, index: number) => (
            <div key={petition.slug} className="block">
              <Card className="h-full overflow-hidden transition-all duration-300 hover:shadow-md hover:border-primary/30 transform hover:scale-[1.02] hover:translate-y-[-4px] group flex flex-col">
                <Link href={`/petitions/${petition.slug}${[...selectedTopTopics, ...searchAddedTopics].length > 0 ? `?topics=${[...selectedTopTopics, ...searchAddedTopics].join(",")}` : ""}`} className="block flex-grow flex flex-col">
                  <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
                    <div className="absolute inset-0 bg-muted">
                      <Image
                        src={petition.image_url}
                        blurDataURL={`${petition.image_url}?width=20`}
                        alt={petition.title}
                        width={400}
                        height={225} // 16:9 aspect ratio for 400px width
                        quality={index < 4 ? 75 : 50}
                        priority={index < 4}
                        loading={index < 4 ? "eager" : "lazy"}
                        style={{
                          objectFit: "cover",
                          width: "100%",
                          height: "100%",
                          position: "absolute",
                          top: 0,
                          left: 0
                        }}
                        className="transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    
                    {/* Badges - Hot Badge and $ Badge */}
                    <div className="absolute top-4 left-4 flex items-center gap-2 z-10">
                      {/* Hot Badge - shows for any petition with "hot" status */}
                      {petition.status === "hot" && (
                        <div className="bg-red-500/90 text-white px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1">
                          <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                          <span className="font-semibold">Hot 🔥</span>
                        </div>
                      )}
                      {/* $ Badge - shows when current_amount is not zero */}
                      {petition.status === "crowdfunding" && petition.current_amount != null && petition.current_amount !== 0 && Number(petition.current_amount) > 0 && (
                        <div className="bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 text-yellow-900 px-3 py-1 rounded-full text-sm font-medium flex items-center gap-1 relative overflow-hidden group transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg cursor-pointer">
                          <span className="font-semibold relative z-10">{formatCurrency(petition.current_amount)}</span>
                          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Speaker names instead of avatars */}
                  {petition.speakers && petition.speakers.length > 0 && (
                    <div className="px-6 pt-4 pb-0">
                      <p className="text-sm text-muted-foreground">
                        {petition.speakers.slice(0, 3).map((speaker, idx) => (
                          <span key={idx}>
                            <span
                              className="hover:text-primary cursor-pointer transition-colors"
                              onClick={(e) => handleSpeakerClick(speaker, petition.speakers || [], idx, e)}
                            >
                              {speaker.name || `Speaker ${idx + 1}`}
                            </span>
                            {idx < (petition.speakers ? Math.min(petition.speakers.length, 3) - 1 : 0) && <span> x </span>}
                          </span>
                        ))}
                        {petition.speakers.length > 3 && <span> +{petition.speakers.length - 3}</span>}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-col flex-grow">
                    <CardHeader className="pt-3 pb-1">
                      <h3 className="text-xl font-bold transition-colors duration-300 group-hover:text-primary line-clamp-3">{petition.title}</h3>
                    </CardHeader>
                    <CardContent className="pt-1 flex-grow flex flex-col">
                      <p className="text-muted-foreground mb-4 min-h-[3rem] line-clamp-3 js-description">{petition.hook}</p>

                      <div className="mt-auto">
                        <div className="flex items-center text-sm">
                          {/* Topics section */}
                          {petition.topics && petition.topics.length > 0 && (
                            <div className="flex items-center mr-2">
                              <div className="flex items-center gap-1.5">
                                {(() => {
                                  const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                  return orderedTopics.length > 0 && (
                                    <span
                                      key={0}
                                      className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                      onClick={(e) => handleTopicSelectionInPetition(orderedTopics[0], e)}
                                    >
                                      {orderedTopics[0]}
                                    </span>
                                  );
                                })()}

                                {(() => {
                                  const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                  return orderedTopics.length > 1 && orderedTopics[0].length <= 15 &&
                                    (orderedTopics[0].length + orderedTopics[1].length <= 25) && (
                                      <span
                                        key={1}
                                        className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                        onClick={(e) => handleTopicSelectionInPetition(orderedTopics[1], e)}
                                      >
                                        {orderedTopics[1]}
                                      </span>
                                    );
                                })()}

                                {(() => {
                                  const orderedTopics = orderedTopicsMap.get(petition.slug) || [];
                                  const displayCount = (orderedTopics[0].length <= 15 &&
                                    (orderedTopics[0].length + (orderedTopics[1]?.length || 0) <= 25)) ? 2 : 1;
                                  
                                  return orderedTopics.length > displayCount && (
                                    <div className="relative">
                                      <span
                                        className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                        onMouseEnter={() => {
                                          handleKeepDropdownOpen();
                                          setActiveTopicDropdown(petition.slug);
                                        }}
                                        onMouseLeave={handleCloseDropdown}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (activeTopicDropdown === petition.slug) {
                                            setActiveTopicDropdown(null);
                                          } else {
                                            setActiveTopicDropdown(petition.slug);
                                          }
                                        }}
                                      >
                                        +{orderedTopics.length - displayCount}
                                      </span>

                                      {activeTopicDropdown === petition.slug && (
                                        <div
                                          className="absolute bottom-full left-0 mb-1 z-50 bg-card p-2 rounded-md border border-border shadow-lg min-w-[150px]"
                                          onMouseEnter={handleKeepDropdownOpen}
                                          onMouseLeave={handleCloseDropdown}
                                        >
                                          <div className="flex flex-wrap gap-1.5">
                                            {orderedTopics.slice(displayCount).map((topic, index) => (
                                              <span
                                                key={index}
                                                className="text-xs bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-sm cursor-pointer transition-colors duration-200"
                                                onClick={(e) => {
                                                  e.preventDefault();
                                                  e.stopPropagation();
                                                  setActiveTopicDropdown(null);
                                                  handleTopicSelectionInPetition(topic);
                                                }}
                                              >
                                                {topic}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                          )}

                          {/* Separator and Supporters count grouped together */}
                          <div className="flex items-center shrink-0">
                            {/* Center dot separator */}
                            {petition.topics && petition.topics.length > 0 && (
                              <div className="mx-2 text-muted-foreground">•</div>
                            )}

                            {/* Supporters count */}
                            <div className="flex items-center">
                              <div className="mr-1">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-1 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                                  <circle cx="9" cy="7" r="4"></circle>
                                  <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                                  <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                                </svg>
                              </div>
                              <span className="font-medium">
                                {petition.total_signatures_count ? petition.total_signatures_count : 0}
                                <span className="hidden sm:inline">
                                  {petition.total_signatures_count && petition.total_signatures_count === 1 ? " supporter" : " supporters"}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </div>
                </Link>
                <CardFooter className="flex flex-row space-x-2 pt-0">
                  <div
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="flex-1"
                  >
                    <ShareDialog
                      title={petition.title}
                      shareUrl={typeof window !== "undefined" ? `${window.location.origin}/petitions/${petition.slug}` : ""}
                      shareText={`I found this petition to make an important conversation happen! Help bring "${petition.title}" to life`}
                      speakers={petition.speakers}
                      onShare={(platform) => captureEvent("petition_v1:petition_share", { petition_slug: petition.slug, platform })}
                    >
                      <Button
                        variant="outline"
                        className="w-full"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="">
                          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                          <polyline points="16 6 12 2 8 6" />
                          <line x1="12" y1="2" x2="12" y2="15" />
                        </svg>
                        Share
                      </Button>
                    </ShareDialog>
                  </div>
                  <PetitionSignButton petition={petition} userSignedIn={userSignedIn} />
                </CardFooter>
              </Card>
            </div>
          ))}
        </div>
      )}

      {/* Speaker Dialog */}
      {selectedSpeaker && (
        <SpeakerCardDialog
          speaker={selectedSpeaker}
          allSpeakers={speakersForDialog}
          currentIndex={selectedSpeakerIndex}
          open={speakerDialogOpen}
          onOpenChange={setSpeakerDialogOpen}
        />
      )}
    </>
  );
} 
