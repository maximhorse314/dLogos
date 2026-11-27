import React, { useRef, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

import { ChevronLeft, ChevronRight, Users, Calendar, MapPin, Flame, ArrowRight, Mic } from "lucide-react";
import { Pencil1Icon } from "@radix-ui/react-icons";
import Link from "next/link";
import Image from "next/image";
import type { Petition } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
import { 
  getAvatarImageUrl, 
  formatCurrency,
  generateProfileUrl,
  generateDisplayName,
  getInitials,
} from "@/utils/utils";

interface CarouselItem {
  id: string;
  title: string;
  description?: string;
  image_url?: string;
  href: string;
  metadata?: Record<string, any>;
}

interface TopContentCarouselProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  petitions?: Petition[];
  podcasts?: Podcast[];
  scrollToActivePetitions?: () => void;
  seeAllText?: string;
  onSeeAllClick?: () => void;
  itemType?: "petition" | "podcast";
}

export default function TopContentCarousel({ 
  title = "Hot Petitions",
  subtitle = "Petitions that are trending on dLogos.",
  icon = <Flame className="w-6 h-6 text-purple-600 dark:text-purple-400" />,
  petitions = [],
  podcasts = [],
  scrollToActivePetitions,
  seeAllText = "See all",
  onSeeAllClick,
  itemType = "petition"
}: TopContentCarouselProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [showLeftButton, setShowLeftButton] = useState(false);
  const [showRightButton, setShowRightButton] = useState(false);
  const [isClient, setIsClient] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  // Function to strip HTML tags from text
  const stripHtmlTags = (html: string): string => {
    if (!html) return "";
    return html.replace(/<[^>]*>/g, "").trim();
  };

  // Transform petitions data to carousel items
  const transformPetitions = (petitions: Petition[]): CarouselItem[] => {
    return petitions.slice(0, 8).map(petition => ({
      id: petition.id,
      title: petition.title,
      description: petition.hook,
      image_url: petition.image_url,
      href: `/petitions/${petition.slug}`,
      metadata: {
        type: "petition",
        signaturesCount: petition.total_signatures_count || 0,
        speakers: petition.speakers || [],
        topics: petition.topics || [],
        scheduled_at: petition.scheduled_at,
        location: petition.location,
        status: petition.status,
        current_amount: petition.current_amount
      }
    }));
  };

  // Transform podcasts data to carousel items
  const transformPodcasts = (podcasts: Podcast[]): CarouselItem[] => {
    return podcasts.slice(0, 8).map(podcast => {
      // Calculate total votes from all nominees
      const totalVotes = (podcast.top_nominees || []).reduce((sum, nominee) => {
        return sum + (nominee.votes_count || 0);
      }, 0);

      return {
        id: podcast.id,
        title: podcast.name,
        description: podcast.description,
        image_url: podcast.image_url,
        href: `/podcasts/${podcast.slug}`,
        metadata: {
          type: "podcast",
          nominees: podcast.top_nominees || [],
          categories: podcast.categories || [],
          totalEpisodes: podcast.total_episodes_count || 0,
          followersCount: podcast.followers_count || 0,
          totalVotes: totalVotes
        }
      };
    });
  };

  const currentItems = itemType === "petition" 
    ? transformPetitions(petitions)
    : transformPodcasts(podcasts);

  // Check scroll position to show/hide navigation buttons
  const checkScrollButtons = () => {
    if (!scrollContainerRef.current) return;
    
    const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
    setShowLeftButton(scrollLeft > 0);
    setShowRightButton(scrollLeft < scrollWidth - clientWidth - 10);
  };

  useEffect(() => {
    setIsMounted(true);
    setIsClient(true);
    checkScrollButtons();
    const container = scrollContainerRef.current;
    if (container) {
      container.addEventListener("scroll", checkScrollButtons);
      return () => container.removeEventListener("scroll", checkScrollButtons);
    }
  }, [currentItems]);

  const scroll = (direction: "left" | "right") => {
    if (!scrollContainerRef.current) return;
    
    const scrollAmount = 300;
    const currentScroll = scrollContainerRef.current.scrollLeft;
    const targetScroll = direction === "left" 
      ? currentScroll - scrollAmount 
      : currentScroll + scrollAmount;
    
    scrollContainerRef.current.scrollTo({
      left: targetScroll,
      behavior: "smooth"
    });
  };

  const renderPetitionCard = (item: CarouselItem) => (
    <Link href={item.href} key={item.id} className="block">
      <Card className="h-full transition-all duration-300 cursor-pointer bg-transparent border-2 hover:border-2 border-gray-300 dark:border-gray-700/30 backdrop-blur-sm hover:bg-white/5 dark:hover:bg-gray-800/5 hover:border-purple-500/80 dark:hover:border-purple-400/60 hover:shadow-2xl hover:shadow-purple-500/20 hover:-translate-y-1 hover:scale-[1.01] group/card rounded-lg overflow-hidden">
        <div className="relative h-40 w-full">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.title}
              fill
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-purple-500 to-blue-600 flex items-center justify-center">
              <Users className="w-8 h-8 text-white" />
            </div>
          )}
          
          {/* Badges - Hot Badge, $ Badge, and Status Badge */}
          <div className="absolute top-3 left-3 flex items-center gap-2 z-10">
            {/* Hot Badge - shows for any petition with "hot" status */}
            {item.metadata?.status === "hot" && (
              <Badge className="bg-red-500/90 hover:bg-red-500 text-white text-xs px-2 py-1 backdrop-blur-sm flex items-center gap-1">
                <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
                Hot 🔥
              </Badge>
            )}
            
            {/* $ Badge - shows when current_amount is not zero */}
            {item.metadata?.current_amount != null && item.metadata.current_amount !== 0 && Number(item.metadata.current_amount) > 0 && (
              <Badge className="bg-yellow-500/90 hover:bg-yellow-500 text-white text-xs px-2 py-1 backdrop-blur-sm">
                {formatCurrency(item.metadata.current_amount)}
              </Badge>
            )}
            
            {/* Status Badge */}
            {item.metadata?.scheduled_at && (
              <Badge className="bg-green-500/90 hover:bg-green-500 text-white text-xs px-2 py-1 backdrop-blur-sm">
                📅 Scheduled
              </Badge>
            )}
          </div>

          {/* Gradient overlay for text readability */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/40 to-transparent" />
          
          {/* Content overlay */}
          <div className="absolute bottom-3 left-3 right-3 text-white transition-transform duration-300 ease-in-out group-hover/card:-translate-y-8 px-2 py-2 rounded-lg"
            style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}
          >
            <h3 className="font-semibold text-base leading-tight mb-1 line-clamp-1" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {item.title}
            </h3>
            
            <p className="text-sm text-white/90 line-clamp-2 mb-2 font-medium" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {item.description || "Join the conversation"}
            </p>

            {/* Petition Stats */}
            <div className="flex items-center justify-between text-xs mb-2">
              {item.metadata?.scheduled_at && (
                <div className="flex items-center gap-1">
                  <Calendar className="w-3 h-3" />
                  <span className="text-white/80">Event</span>
                </div>
              )}
            </div>

            {/* Bottom row: Speakers (left) and Signature count (right) */}
            <div className="flex items-center justify-between">
              {/* Nominated Speakers - Left side */}
              {item.metadata?.speakers && item.metadata.speakers.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="flex -space-x-1">
                    {item.metadata.speakers.slice(0, 3).map((speaker: any, index: number) => (
                      <Avatar key={index} className="w-5 h-5 border-2 border-white/50">
                        <AvatarImage src={speaker.image_url} alt={speaker.name} />
                        <AvatarFallback className="text-xs bg-gray-600 text-white">
                          {speaker.name?.charAt(0)}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                    {item.metadata.speakers && item.metadata.speakers.length > 3 && (
                      <div className="w-5 h-5 rounded-full bg-white/20 border-2 border-white/50 flex items-center justify-center">
                        <span className="text-[10px] text-white">+{item.metadata.speakers.length - 3}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Signature count - Right side */}
              <div className="flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span className="text-white text-xs">{item.metadata?.signaturesCount || 0} signatures</span>
              </div>
            </div>
          </div>
          
          {/* Sign Button - Appears on Hover */}
          <div className="absolute bottom-0 left-0 right-0 p-3 opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 ease-in-out">
            <Button 
              size="sm" 
              className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700 font-medium text-sm py-3 rounded-md transition-all duration-300 ease-in-out hover:bg-gradient-to-r hover:from-purple-600 hover:to-blue-500 dark:hover:from-purple-600 dark:hover:to-blue-600 hover:scale-[1.02] hover:shadow-xl"
            >
              <span className="flex items-center justify-center">
                <Pencil1Icon className="mr-2 h-4 w-4" /> Sign petition
              </span>
            </Button>
          </div>
        </div>
      </Card>
    </Link>
  );

  const renderPodcastCard = (item: CarouselItem) => (
    <Link href={item.href} key={item.id} className="block">
      <Card className="h-full transition-all duration-300 cursor-pointer bg-transparent border-2 hover:border-2 border-gray-300 dark:border-gray-700/30 backdrop-blur-sm hover:bg-white/5 dark:hover:bg-gray-800/5 hover:border-orange-500/80 dark:hover:border-orange-400/60 hover:shadow-2xl hover:shadow-orange-500/20 hover:-translate-y-1 hover:scale-[1.01] group/card rounded-lg overflow-hidden">
        <div className="relative h-40 w-full">
          {item.image_url ? (
            <Image
              src={item.image_url}
              alt={item.title}
              fill
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center">
              <Mic className="w-8 h-8 text-white" />
            </div>
          )}

          {/* Dark overlay for text readability */}
          <div className="absolute inset-0 bg-black/40" />
          
          {/* Gradient overlay for text readability */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/40 to-transparent" />
          
          {/* Content overlay */}
          <div className="absolute bottom-3 left-3 right-3 text-white transition-transform duration-300 ease-in-out group-hover/card:-translate-y-8 px-2 py-2 rounded-lg"
            style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}
          >
            <h3 className="font-semibold text-base leading-tight mb-1 line-clamp-1" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {item.title}
            </h3>
            
            <p className="text-sm text-white/90 line-clamp-2 mb-2 font-medium" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {stripHtmlTags(item.description || "") || "Nominate your dream guest"}
            </p>

            {/* Bottom row: Nominees (left) and Nominee count (right) */}
            <div className="flex items-center justify-between">
              {/* Top Nominees - Left side */}
              {item.metadata?.nominees && item.metadata.nominees.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="flex -space-x-2">
                    {item.metadata.nominees.slice(0, 3).map((nominee: any, index: number) => (
                      <Link 
                        key={index} 
                        href={generateProfileUrl(nominee.nominee) || "#"} 
                        className="relative"
                      >
                        <Avatar className="w-5 h-5 border border-white/80 ring-1 ring-black/10 hover:border-white transition-colors" style={{ zIndex: 10 - index }}>
                          <AvatarImage src={getAvatarImageUrl(nominee.nominee?.image_url) || undefined} alt={generateDisplayName(nominee.nominee)} />
                          <AvatarFallback className="text-xs bg-gray-600 text-white">
                            {getInitials(generateDisplayName(nominee.nominee))}
                          </AvatarFallback>
                        </Avatar>
                      </Link>
                    ))}
                    {item.metadata.nominees && item.metadata.nominees.length > 3 && (
                      <div className="w-5 h-5 rounded-full bg-white/20 border border-white/80 ring-1 ring-black/10 flex items-center justify-center" style={{ zIndex: 5 }}>
                        <span className="text-[10px] text-white font-medium">+{item.metadata.nominees.length - 3}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Vote count - Right side */}
              <div className="flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span className="text-white text-xs">{item.metadata?.totalVotes || 0} supporters</span>
              </div>
            </div>
          </div>
          
          {/* Nominate Button - Appears on Hover */}
          <div className="absolute bottom-0 left-0 right-0 p-3 opacity-0 group-hover/card:opacity-100 transition-opacity duration-300 ease-in-out">
            <Button 
              size="sm" 
              className="w-full bg-gradient-to-r from-orange-600 to-red-600 text-white hover:from-orange-700 hover:to-red-700 font-medium text-sm py-3 rounded-md transition-all duration-300 ease-in-out hover:bg-gradient-to-r hover:from-orange-600 hover:to-red-500 dark:hover:from-orange-600 dark:hover:to-red-600 hover:scale-[1.02] hover:shadow-xl"
            >
              <span className="flex items-center justify-center">
                <Mic className="mr-2 h-4 w-4" /> Nominate guest
              </span>
            </Button>
          </div>
        </div>
      </Card>
    </Link>
  );

  if (currentItems.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-7xl mx-auto py-6">
        {/* Header with Title and See All */}
        <div className="flex items-center justify-between mb-4 sm:mb-6">
          <div className="flex items-center gap-2 sm:gap-3">
              <div className="w-8 h-8 sm:w-10 sm:h-10 aspect-square flex items-center justify-center mr-2 bg-gradient-to-r from-purple-500/10 to-blue-500/10 dark:from-purple-400/20 dark:to-blue-400/20 rounded-full border border-purple-200/30 dark:border-purple-400/30">
                {icon}
              </div>
            <div>
              <h2 className="text-lg sm:text-2xl font-bold text-gray-900 dark:text-white leading-tight">
                {title}
              </h2>
              <p className="text-sm sm:text-lg text-gray-600 dark:text-gray-400 leading-tight mt-2 sm:mt-1">
                {subtitle}
              </p>
            </div>
          </div>

          <Button 
            onClick={onSeeAllClick || scrollToActivePetitions}
            variant="ghost" 
            className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white px-2 sm:px-3 py-1 sm:py-2"
          >
            <span className="hidden sm:inline">{seeAllText}</span>
            <span className="sm:hidden">See all</span>
            <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 ml-1" />
          </Button>
        </div>

        {/* Carousel Container */}
        <div className="relative group">
          {/* Scroll Container */}
          <div 
            ref={scrollContainerRef}
            className="flex gap-6 overflow-x-auto scrollbar-hide scroll-smooth pb-6 pt-4 px-2"
            style={{
              scrollbarWidth: "none",
              msOverflowStyle: "none",
              WebkitOverflowScrolling: "touch",
            }}
          >
            {currentItems.map((item) => (
              <div 
                key={item.id}
                className="flex-none w-[280px] px-1 py-1"
              >
                {itemType === "petition" ? renderPetitionCard(item) : renderPodcastCard(item)}
              </div>
            ))}
          </div>

          {/* Navigation Buttons - Only show when mounted and there's overflow */}
          {isMounted && isClient && currentItems.length > 1 && (
            <>
              {/* Left Button */}
              <button
                onClick={() => scroll("left")}
                className={`absolute left-4 top-1/2 transform -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/90 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700 transition-all duration-200 flex items-center justify-center shadow-lg ${
                  showLeftButton ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              {/* Right Button */}
              <button
                onClick={() => scroll("right")}
                className={`absolute right-4 top-1/2 transform -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/90 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700 transition-all duration-200 flex items-center justify-center shadow-lg ${
                  showRightButton ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>

        {/* Custom CSS to hide scrollbar */}
        <style jsx>{`
          .scrollbar-hide {
            -ms-overflow-style: none;
            scrollbar-width: none;
          }
          .scrollbar-hide::-webkit-scrollbar {
            display: none;
          }
        `}</style>
      </div>
  );
} 
