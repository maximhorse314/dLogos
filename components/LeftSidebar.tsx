import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/router";
import { useAuthState } from "hooks/useAuthState";
import { clsx } from "clsx";
import { useState, useMemo, useRef, useEffect, useCallback, memo } from "react";
import {
  Mic,
  Users,
  Building,
  Headphones,
  DollarSign,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Menu,
  List,
  Grid3X3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  BadgeCheck,
  Plus,
  Check,
  Compass,
  Radio,
  Heart,
  Sparkles,
  Activity,
  BarChart3,
  Dices,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getInitials } from "@/utils/utils";
import { getFavoritesNudgeState, dismissFavoritesNudge, FAVORITES_NUDGE_EVENT } from "@/utils/favoritesNudge";
import { FavoriteItem as BaseFavoriteItem, PodcastNominationsDataFetcher } from "@/components/FavoritePodcastsList";
import { PodcastNomination } from "@/interfaces/podcast";
import { ClientOnly } from "@/components/common/ClientOnly";
import { useFavoritePodcastsQuery } from "@/hooks/queries/useFavoritePodcastsQuery";
import { useFavoriteSpeakersQuery } from "@/hooks/queries/useFavoriteSpeakersQuery";
import { useNominationFavoritesQuery } from "@/hooks/queries/useNominationFavoritesQuery";
import { useFavoriteEpisodesQuery } from "@/hooks/queries/useFavoriteEpisodesQuery";

// `*.preview` routes only exist outside the production build (next.config.js),
// so links to them are dropped there rather than pointing at a 404.
const previewRoutesEnabled = process.env.NEXT_PUBLIC_PREVIEW_ROUTES === "true";

const navigationItems = [
  { name: "Explore", icon: Compass, href: "/explore" },
  // Hidden for now (2026-08-07): Activity, Match, Landing, Polls preview nav items.
  // The pulse glyph is Ankit's pick (2026-08-05) for the fan dashboard entry.
  // ...(previewRoutesEnabled
  //   ? [{ name: "Activity", icon: Activity, href: "/prototypes/fan-home-dashboard" }]
  //   : []),
  // ...(previewRoutesEnabled ? [{ name: "Match", icon: Heart, href: "/prototypes/match" }] : []),
  // ...(previewRoutesEnabled
  //   ? [{ name: "Landing", icon: Sparkles, href: "/prototypes/delphi-landing" }]
  //   : []),
  // ...(previewRoutesEnabled ? [{ name: "Polls", icon: BarChart3, href: "/prototypes/polls" }] : []),
  { name: "Podcasts", icon: Mic, href: "/podcasts" },
  // { name: "Episodes", icon: Radio, href: "/episodes" },
  { name: "Speakers", icon: Users, href: "/speakers" },
  { name: "Polls", icon: BarChart3, href: "/polls" },
  // Spin: the slot machine for conversations (full screen, /spin).
  { name: "Spin", icon: Dices, href: "/spin" },
  // Last in the list, so it sits at the bottom of the nav below Polls (Ankit).
  // "/" is the fan's dashboard once signed in, which is what this glyph means;
  // a signed-out visitor lands on the landing page, which is also correct.
  { name: "Activity", icon: Activity, href: "/" },
  // { name: "Topics", icon: Hash, href: "/topics" },
  // { name: "Organizations", icon: Building, href: "/organizations" },
  // { name: "For Hosts", icon: Headphones, href: "/hosts" },
  // { name: "Petitions", icon: FileText, href: "/petitions" },
];

const filterTypes = [
  { id: "all", label: "All" },
  { id: "podcasts", label: "Podcasts" },
  { id: "speakers", label: "Speakers" },
  { id: "nominations", label: "Nominations" },
  { id: "episodes", label: "Episodes" },
];

const sortOptions = [
  { value: "recents", label: "Recents" },
  { value: "alphabetical", label: "Alphabetical" },

];

const viewOptions = [
  { value: "list", icon: Menu, label: "List view" },
  { value: "compact", icon: List, label: "Compact view" },
  { value: "grid", icon: Grid3X3, label: "Grid view" },
];

// Extended FavoriteItem interface to support nominations + episodes
interface FavoriteItem extends Omit<BaseFavoriteItem, "type"> {
  type: "podcasts" | "speakers" | "nominations" | "episodes";
  /** Nominations: podcast artwork shown as a small corner badge on the nominee avatar. */
  badgeLogo?: string;
}

/** Small podcast-artwork badge pinned to a nomination avatar's corner. */
const PodcastCornerBadge = ({ src, size }: { src: string; size: "sm" | "md" }) => (
  <Avatar
    className={clsx(
      "absolute -bottom-1 -right-1 rounded ring-2 ring-white dark:ring-[#0e0b16]",
      size === "sm" ? "w-4 h-4" : "w-5 h-5"
    )}
  >
    <AvatarImage src={src} alt="" className="rounded object-cover" />
    <AvatarFallback className="rounded bg-gray-200 dark:bg-[#251d3a]" />
  </Avatar>
);

const fetcher = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Failed to fetch");
  const result = await response.json();
  return result;
};

/**
 * Prefetch the SSP data route on hover so navigation feels instant.
 * Next.js `<Link prefetch>` only works for static pages, not SSP.
 * `router.prefetch()` triggers the data fetch ahead of the click.
 */
function usePrefetchOnHover(href: string) {
  const router = useRouter();
  const prefetched = useRef(false);
  const onMouseEnter = useCallback(() => {
    if (prefetched.current) return;
    prefetched.current = true;
    router.prefetch(href);
  }, [href, router]);
  return { onMouseEnter };
}

// Memoized collapsed item to prevent re-renders
const CollapsedFavoriteItem = memo(({ item }: { item: FavoriteItem }) => {
  const { onMouseEnter } = usePrefetchOnHover(item.href);
  const tooltipText = useMemo(() => {
    let text = item.name;
    if (item.type === "podcasts" && (item.nomineesCount || 0) > 0) {
      text += `\n${item.nomineesCount} ${item.nomineesCount === 1 ? "nominee" : "nominees"}`;
      if ((item.votesCount || 0) > 0) {
        text += ` • ${item.votesCount} ${item.votesCount === 1 ? "vote" : "votes"}`;
      }
    } else if ((item.type === "nominations" || item.type === "episodes") && item.creator) {
      text += `\n${item.creator}`;
    }
    return text;
  }, [item.name, item.type, item.nomineesCount, item.votesCount, item.creator]);

  // Speakers and nominations show a person — round avatar. Podcasts and
  // episodes show artwork — square.
  const isRound = item.type === "speakers" || item.type === "nominations";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={item.href}
          className={clsx(
            "w-full flex items-center justify-center cursor-pointer transition-all duration-200 rounded-lg",
            "px-2 py-2"
          )}
          prefetch={false}
          onMouseEnter={onMouseEnter}
        >
          <div className="relative w-8 h-8 flex-shrink-0">
            <Avatar className={clsx("w-full h-full", isRound ? "rounded-full" : "rounded-lg")}>
              <AvatarImage
                src={item.logo || undefined}
                alt={item.name}
                className={clsx("object-cover", isRound ? "rounded-full" : "rounded-lg")}
              />
              {/* Browser-cached images load in <300ms, so suppressing the
                  fallback for that window means cached refreshes paint the
                  image directly with no gradient-initials flash. The
                  fallback still shows for genuinely-slow loads. */}
              <AvatarFallback delayMs={300} className={clsx(
                "bg-gradient-to-br from-purple-500/20 to-blue-500/20 text-sm font-semibold text-gray-300",
                isRound ? "rounded-full" : "rounded-lg"
              )}>
                {getInitials(item.name)}
              </AvatarFallback>
            </Avatar>
            {item.type === "nominations" && item.badgeLogo && (
              <PodcastCornerBadge src={item.badgeLogo} size="sm" />
            )}
            {item.active && (
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full flex items-center justify-center">
                <div className="w-1.5 h-1.5 bg-white rounded-full" />
              </div>
            )}
          </div>
        </Link>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={12}>
        <p className="whitespace-pre-line">{tooltipText}</p>
      </TooltipContent>
    </Tooltip>
  );
});

CollapsedFavoriteItem.displayName = "CollapsedFavoriteItem";

// Memoized expanded item to prevent re-renders
const ExpandedFavoriteItem = memo(({ item, viewMode, activeFilter }: {
  item: FavoriteItem;
  viewMode: string;
  activeFilter: string;
}) => {
  const { onMouseEnter } = usePrefetchOnHover(item.href);
  const hasNominees = item.type === "podcasts" && item.topNominees && item.topNominees.length > 0;
  // Speakers and nominations show a person — round avatar. Podcasts and
  // episodes show artwork — square.
  const isRound = item.type === "speakers" || item.type === "nominations";
  const shouldShowTooltip = hasNominees;

  const tooltipContent = useMemo(() => {
    if (hasNominees) {
      return (
        <div className="space-y-1 max-w-xs">
          <p className="font-semibold text-xs mb-2">Top Nominees:</p>
          {item.topNominees!.slice(0, 3).map((nominee: any, idx: number) => (
            <div key={idx} className="flex items-center justify-between text-xs">
              <span className="truncate">{nominee.nominee?.first_name} {nominee.nominee?.last_name || nominee.x_handle}</span>
              <span className="ml-2 text-gray-400">{nominee.votes_count || 0} votes</span>
            </div>
          ))}
        </div>
      );
    }

    return null;
  }, [hasNominees, item.topNominees]);

  const linkContent = (
    <Link
      href={item.href}
      prefetch={false}
      onMouseEnter={onMouseEnter}
      className={clsx(
        "flex cursor-pointer transition-all duration-200 rounded-lg hover:bg-gray-100 dark:hover:bg-[#251d3a]",
        viewMode === "compact" ? "items-center gap-2 p-2" : "items-center gap-3 p-2",
        viewMode === "grid" && "flex-col text-center",
        item.active && "bg-gray-100 dark:bg-[#251d3a]"
      )}
    >
      {/* Logo */}
      <div className={clsx(
        "relative flex-shrink-0",
        viewMode === "compact" ? "w-10 h-10" : "w-12 h-12"
      )}>
        <Avatar className={clsx("w-full h-full", isRound ? "rounded-full" : "rounded-lg")}>
          <AvatarImage
            src={item.logo || undefined}
            alt={item.name}
            className={clsx("object-cover", isRound ? "rounded-full" : "rounded-lg")}
          />
          <AvatarFallback delayMs={300} className={clsx(
            "bg-gradient-to-br from-purple-500/20 to-blue-500/20 font-semibold text-gray-300",
            isRound ? "rounded-full" : "rounded-lg",
            viewMode === "compact" ? "text-sm" : "text-base"
          )}>
            {getInitials(item.name)}
          </AvatarFallback>
        </Avatar>
        {item.type === "nominations" && item.badgeLogo && (
          <PodcastCornerBadge src={item.badgeLogo} size="md" />
        )}
        {item.active && (
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-500 rounded-full flex items-center justify-center">
            <div className="w-1.5 h-1.5 bg-white rounded-full" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className={clsx(
        "flex-1 min-w-0",
        viewMode === "grid" && "w-full mt-2"
      )}>
        <div className={clsx(
          "flex items-center gap-1",
          viewMode === "grid" && "justify-center"
        )}>
          <p className={clsx(
            "font-medium text-gray-700 dark:text-[#a89dba] truncate",
            viewMode === "compact" ? "text-xs" : "text-sm",
            viewMode === "grid" && "text-center"
          )}>
            {item.name}
          </p>
          {item.verified && (
            <BadgeCheck className={clsx(
              "text-gray-700 dark:text-[#a89dba] flex-shrink-0",
              viewMode === "compact" ? "w-3 h-3" : "w-4 h-4"
            )} />
          )}
        </div>
        {viewMode === "list" && (
          <>
            {/* Show nominees/votes for podcasts */}
            {item.type === "podcasts" && (item.nomineesCount || 0) > 0 && (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-gray-500 dark:text-[#7e7287] flex items-center gap-1">
                  <Users className="w-3 h-3" />
                  {item.nomineesCount} {item.nomineesCount === 1 ? "nominee" : "nominees"}
                </span>
                {(item.votesCount || 0) > 0 && (
                  <span className="text-[10px] text-gray-500 dark:text-[#7e7287]">
                    • {item.votesCount} {item.votesCount === 1 ? "vote" : "votes"}
                  </span>
                )}
              </div>
            )}

            {/* Nominations: "on {Podcast}". Episodes: the podcast name. */}
            {(item.type === "nominations" || item.type === "episodes") && item.creator && (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] text-gray-500 dark:text-[#7e7287] truncate">
                  {item.creator}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </Link>
  );

  // Wrap in Tooltip if podcast has nominees (to show the top-nominees list)
  if (shouldShowTooltip) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          {linkContent}
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={12} className="max-w-xs">
          {tooltipContent}
        </TooltipContent>
      </Tooltip>
    );
  }

  return linkContent;
});

ExpandedFavoriteItem.displayName = "ExpandedFavoriteItem";

interface LeftSidebarProps {
  isCollapsed: boolean;
  toggleSidebar: () => void;
}

export function LeftSidebar({ isCollapsed, toggleSidebar }: LeftSidebarProps) {
  const { pathname, push } = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  const homeLink = "/";
  
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("recents");
  const [viewMode, setViewMode] = useState("list");
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [activeFilter, setActiveFilter] = useState("all");
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  // Gold shimmer nudge on the "+" — armed after the user's first petition
  // signature, dismissed for good once they click +. Starts false for SSR
  // parity (the favorites block is client-only) and syncs on mount.
  const [nudgeActive, setNudgeActive] = useState(false);
  useEffect(() => {
    const sync = () => setNudgeActive(getFavoritesNudgeState() === "armed");
    sync();
    window.addEventListener(FAVORITES_NUDGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(FAVORITES_NUDGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const openAddFavorites = useCallback(() => {
    if (typeof window === "undefined") return;
    dismissFavoritesNudge();
    setNudgeActive(false);
    window.dispatchEvent(new CustomEvent("open_onboarding_flow", { detail: { step: 2 } }));
  }, []);

  const filteredNavigationItems = navigationItems;

  const { favorites: rawPodcasts } = useFavoritePodcastsQuery();
  const { speakerItems } = useFavoriteSpeakersQuery();
  const { nominationItems } = useNominationFavoritesQuery();
  const { episodeItems } = useFavoriteEpisodesQuery();

  const [nominationsByPodcast, setNominationsByPodcast] = useState<Record<string, { nomineesCount: number; votesCount: number; topNominees: PodcastNomination[] }>>({});
  const handleNominationsLoaded = useCallback(
    (id: string, data: { nomineesCount: number; votesCount: number; topNominees: PodcastNomination[] }) => {
      setNominationsByPodcast((prev) => ({ ...prev, [id]: data }));
    },
    [],
  );

  const podcastItems = useMemo<Omit<BaseFavoriteItem, "type">[]>(() => {
    return rawPodcasts.map((podcast) => {
      const nom = nominationsByPodcast[podcast.id] ?? { nomineesCount: 0, votesCount: 0, topNominees: [] };
      return {
        id: podcast.id,
        name: podcast.name || "Untitled Podcast",
        logo: podcast.image_url || "",
        creator: podcast.host || "Podcast",
        verified: false,
        active: false,
        dateAdded: new Date(podcast.created_at || Date.now()),
        href: `/podcasts/${podcast.slug}`,
        nomineesCount: nom.nomineesCount,
        votesCount: nom.votesCount,
        topNominees: nom.topNominees,
      };
    });
  }, [rawPodcasts, nominationsByPodcast]);

  const NominationsFetchers = useMemo(() => {
    return rawPodcasts.map((podcast) => (
      <PodcastNominationsDataFetcher
        key={podcast.id}
        podcastId={podcast.id}
        onDataReady={(data) => handleNominationsLoaded(podcast.id, data)}
      />
    ));
  }, [rawPodcasts, handleNominationsLoaded]);

  const checkScrollability = () => {
    if (carouselRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 1);
    }
  };

  useEffect(() => {
    checkScrollability();
    const handleResize = () => checkScrollability();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const scrollCarousel = (direction: "left" | "right") => {
    if (carouselRef.current) {
      const scrollAmount = 120;
      const newScrollLeft = carouselRef.current.scrollLeft + (direction === "right" ? scrollAmount : -scrollAmount);
      carouselRef.current.scrollTo({
        left: newScrollLeft,
        behavior: "smooth"
      });
    }
  };

  // Trackpad/mouse-wheel vertical deltas don't scroll a horizontal container —
  // translate them so two-finger scrolling over the pills moves them sideways.
  const handleCarouselWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = carouselRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const getAllItems = useMemo((): FavoriteItem[] => {
    const items: FavoriteItem[] = [];

    // Add favorite podcasts - already processed by useFavoritePodcastsWithNominations hook
    podcastItems.forEach((item) => {
      items.push({
        ...item,
        type: "podcasts" as const,
      });
    });

    // Add favorite speakers - already processed by useFavoriteSpeakers hook
    speakerItems.forEach((item) => {
      items.push({
        ...item,
        type: "speakers" as const,
      });
    });

    // Add favorite nominations - already processed by useNominationFavoritesQuery
    nominationItems.forEach((item) => {
      items.push({
        ...item,
        type: "nominations" as const,
      });
    });

    // Add favorite episodes - already processed by useFavoriteEpisodesQuery
    episodeItems.forEach((item) => {
      items.push({
        ...item,
        type: "episodes" as const,
      });
    });

    // Filter by type
    if (activeFilter !== "all") {
      return items.filter(item => item.type === activeFilter);
    }

    return items;
  }, [podcastItems, speakerItems, nominationItems, episodeItems, activeFilter]);

  const filteredAndSortedItems = useMemo(() => {
    let filtered = getAllItems.filter(item =>
      item.name?.toLowerCase().includes(searchQuery.toLowerCase())
    );

    switch (sortBy) {
      case "recents":
        return filtered.sort((a, b) => b.dateAdded.getTime() - a.dateAdded.getTime());
      case "alphabetical":
        return filtered.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
      default:
        return filtered;
    }
  }, [getAllItems, searchQuery, sortBy]);

  const handleLogoClick = (e: React.MouseEvent) => {
    e.preventDefault();
    // If already on the home page, scroll to top instantly
    if (pathname === homeLink) {
      window.scrollTo({ top: 0, behavior: "auto" });
    } else {
      // Navigate to home and scroll to top
      push(homeLink).then(() => {
        window.scrollTo({ top: 0, behavior: "auto" });
      });
    }
  };

  return (
    <TooltipProvider delayDuration={0}>
      {/* Render the nominations fetcher components for each podcast */}
      <>{NominationsFetchers}</>
      
      <div className={clsx(
        "fixed left-0 top-0 h-full bg-white dark:bg-[#0e0b16] border-r border-gray-200 dark:border-[#251d3a] flex flex-col z-50 hidden md:flex transition-all duration-150",
        isCollapsed ? "w-16" : "w-64"
      )}>
        {/* Logo - matches navbar height */}
      <div className={clsx(
        "h-14 px-3 flex items-center",
        isCollapsed ? "justify-center" : "justify-between"
      )}>
        {isCollapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={toggleSidebar}
                className="flex items-center justify-center group p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors"
              >
                <div className="w-6 h-6 flex items-center justify-center">
                  <Image 
                    src="/dLogos_logo.svg" 
                    alt="dLogos" 
                    width={20}
                    height={20}
                    className="h-5 w-5 object-contain group-hover:hidden"
                  />
                  <PanelLeftOpen className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hidden group-hover:block" />
                </div>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              <p>Open sidebar</p>
            </TooltipContent>
          </Tooltip>
        ) : (
          <>
            <a href={homeLink} onClick={handleLogoClick} className="flex items-center overflow-hidden pl-2 cursor-pointer">
              <Image 
                src="/dLogos_full_text_white.svg" 
                alt="dLogos" 
                width={120}
                height={24}
                className="h-6 w-auto object-contain dark:block hidden"
              />
              <Image 
                src="/dLogos_full_text_black.svg" 
                alt="dLogos" 
                width={120}
                height={24}
                className="h-6 w-auto object-contain dark:hidden block"
              />
            </a>
            
            {/* Toggle Button */}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleSidebar}
                  className="p-1.5 hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-lg transition-colors flex-shrink-0"
                >
                  <PanelLeftClose className="w-5 h-5 text-gray-500 dark:text-[#7e7287]" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>Collapse sidebar</p>
              </TooltipContent>
            </Tooltip>
          </>
        )}
      </div>

      {/* Navigation */}
      <nav className="px-3 py-2 space-y-0.5">
        {filteredNavigationItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          
          const linkContent = (
            <Link
              key={item.name}
              href={item.href}
              className={clsx(
                "w-full flex items-center rounded-lg transition-all duration-200",
                "hover:bg-gray-100 dark:hover:bg-[#251d3a]",
                isActive 
                  ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]" 
                  : "text-gray-500 dark:text-[#7e7287]",
                isCollapsed ? "justify-center px-2 py-2.5" : "gap-2 px-2 py-2"
              )}
              prefetch={true}
            >
              <Icon className="w-4 h-4 flex-shrink-0" />
              {!isCollapsed && (
                <span className="font-medium text-sm">{item.name}</span>
              )}
            </Link>
          );

          return isCollapsed ? (
            <Tooltip key={item.name}>
              <TooltipTrigger asChild>
                {linkContent}
              </TooltipTrigger>
              <TooltipContent side="right">
                <p>{item.name}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            linkContent
          );
        })}
      </nav>

      {/* Divider */}
      <div className="mx-3 my-1.5 border-t border-gray-200 dark:border-[#251d3a]" />

      {/* Your Favorites — size-preserving placeholder during SSR + first
          paint so the cached-icons path is `prev DOM → empty → icons` rather
          than `prev DOM → skeleton → icons`. The pulsing skeleton was the
          most visible stage of the on-refresh flicker for cached users; for
          signed-out users it was also misleading (implying loading when
          there's nothing to load). flex-1 matches the height the favorites
          section will occupy after mount, so no layout shift. */}
      <ClientOnly fallback={<div className="flex-1" aria-hidden="true" />}>
        {userSignedIn && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Header */}
          {!isCollapsed && (
            <div className="px-3 py-3 pb-2">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-gray-400 dark:text-[#635a6e] uppercase tracking-wider">
                  Your Favorites
                </h3>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={openAddFavorites}
                      className={clsx(
                        "p-1 rounded hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors",
                        nudgeActive && "nudge-ring"
                      )}
                      aria-label="Add favorites"
                    >
                      <Plus className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba]" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">
                    <p>Add favorites</p>
                  </TooltipContent>
                </Tooltip>
              </div>

            {/* Filter Pills */}
            <div className="mb-3 -mx-3">
              <div className="relative flex items-center">
                {/* Left Fade Gradient - only show when can scroll left */}
                {canScrollLeft && (
                  <div className="absolute left-0 z-20 w-12 h-full bg-gradient-to-r from-white dark:from-[#0e0b16] via-white/60 dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
                )}
                
                {/* Left Arrow - only show when can scroll left */}
                {canScrollLeft && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => scrollCarousel("left")}
                        className="absolute left-0 z-30 w-8 h-8 flex items-center justify-center bg-white/80 dark:bg-[#0e0b16]/80 backdrop-blur-sm rounded-full shadow-lg hover:bg-white dark:hover:bg-[#0e0b16] transition-all duration-200"
                        style={{ marginLeft: "4px" }}
                      >
                        <ChevronLeft className="w-4 h-4 text-gray-400" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p>Scroll left</p>
                    </TooltipContent>
                  </Tooltip>
                )}
                
                {/* Pills Container. Padding is CONSTANT on purpose: tying it to
                    canScrollLeft/Right made scrollWidth change exactly at the
                    scroll boundary, which re-toggled the state — an oscillation
                    that felt janky and could keep the last pill unreachable.
                    No scroll-smooth class: it animates the wheel-driven
                    scrollLeft writes below into rubber-banding; arrow clicks
                    stay smooth via scrollTo({behavior:"smooth"}). */}
                <div
                  ref={carouselRef}
                  className="flex gap-2 overflow-x-auto scrollbar-hide px-3"
                  onScroll={checkScrollability}
                  onWheel={handleCarouselWheel}
                  style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}
                >
                  {filterTypes.map((filter) => (
                        <button
                          key={filter.id}
                          onClick={() => setActiveFilter(filter.id)}
                          className={clsx(
                            "px-3 py-1.5 text-xs font-medium rounded-full transition-all duration-200 whitespace-nowrap flex-shrink-0",
                            activeFilter === filter.id
                              ? "bg-gray-200 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba] border border-gray-300 dark:border-[#3a3152]"
                              : "bg-transparent text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba] border border-transparent"
                          )}
                        >
                          {filter.label}
                        </button>
                  ))}
                </div>

                {/* Right Fade Gradient - only show when can scroll right */}
                {canScrollRight && (
                  <div className="absolute right-0 z-20 w-12 h-full bg-gradient-to-l from-white dark:from-[#0e0b16] via-white/60 dark:via-[#0e0b16]/60 to-transparent pointer-events-none" />
                )}

                {/* Right Arrow - only show when can scroll right */}
                {canScrollRight && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        onClick={() => scrollCarousel("right")}
                        className="absolute right-0 z-30 w-8 h-8 flex items-center justify-center bg-white/80 dark:bg-[#0e0b16]/80 backdrop-blur-sm rounded-full shadow-lg hover:bg-white dark:hover:bg-[#0e0b16] transition-all duration-200"
                        style={{ marginRight: "4px" }}
                      >
                        <ChevronRight className="w-4 h-4 text-gray-400" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="right">
                      <p>Scroll right</p>
                    </TooltipContent>
                  </Tooltip>
                )}
              </div>
            </div>

            {/* Controls Row */}
            <div className="flex items-center justify-between">
              {/* Left side - Search (icon or expanded) */}
              <div className="flex items-center flex-1 min-w-0">
                {showSearch ? (
                  <div className="relative flex-1 max-w-xs bg-gray-100 dark:bg-[#251d3a] rounded-full px-3 py-2">
                    <div className="flex items-center">
                      <Search className="w-4 h-4 text-gray-500 dark:text-[#7e7287] mr-3" />
                      <input
                        type="text"
                        placeholder="Search in Your Library"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onBlur={() => {
                          if (!searchQuery) {
                            setShowSearch(false);
                          }
                        }}
                        autoFocus
                        className="flex-1 bg-transparent border-none outline-none text-sm text-gray-700 dark:text-[#a89dba] placeholder-gray-400 dark:placeholder-[#635a6e]"
                      />
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => setShowSearch(true)}
                    className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-[#251d3a] transition-colors"
                  >
                    <Search className="w-4 h-4 text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba]" />
                  </button>
                )}
              </div>

              {/* Right side - Sort Dropdown */}
              <div className="relative">
                <button
                  onClick={() => setShowSortDropdown(!showSortDropdown)}
                  className="flex items-center gap-1 text-sm text-gray-500 dark:text-[#7e7287] hover:text-gray-700 dark:hover:text-[#a89dba] transition-colors"
                >
                  {!showSearch && (
                    <span>{sortOptions.find(opt => opt.value === sortBy)?.label}</span>
                  )}
                  <Menu className="w-4 h-4" />
                </button>
                
                {showSortDropdown && (
                  <div className="absolute top-full right-0 mt-1 bg-white dark:bg-[#0e0b16] border border-gray-200 dark:border-[#251d3a] rounded-lg shadow-lg z-10 min-w-[160px]">
                    {/* Sort by section */}
                    <div className="px-3 py-2 text-xs text-gray-400 dark:text-[#635a6e] uppercase tracking-wider border-b border-gray-200 dark:border-[#3a3152]">
                      Sort by
                    </div>
                    {sortOptions.map((option) => (
                      <button
                        key={option.value}
                        onClick={() => {
                          setSortBy(option.value);
                          setShowSortDropdown(false);
                        }}
                        className={clsx(
                          "w-full text-left px-3 py-2 text-sm transition-colors flex items-center justify-between",
                          sortBy === option.value
                            ? "bg-gray-100 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]"
                            : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba]"
                        )}
                      >
                        <span>{option.label}</span>
                        {sortBy === option.value && (
                          <Check className="w-4 h-4 text-gray-700 dark:text-[#a89dba]" />
                        )}
                      </button>
                    ))}
                    
                    {/* View as section */}
                    <div className="px-3 py-2 text-xs text-gray-400 dark:text-[#635a6e] uppercase tracking-wider border-t border-gray-200 dark:border-[#3a3152]">
                      View as
                    </div>
                    <div className="flex items-center justify-center gap-1 p-3">
                      {viewOptions.map((option) => {
                        const Icon = option.icon;
                        return (
                          <Tooltip key={option.value}>
                            <TooltipTrigger asChild>
                              <button
                                onClick={() => {
                                  setViewMode(option.value);
                                  setShowSortDropdown(false);
                                }}
                                className={clsx(
                                  "p-2 rounded transition-colors",
                                  viewMode === option.value
                                    ? "bg-gray-200 dark:bg-[#251d3a] text-gray-700 dark:text-[#a89dba]"
                                    : "text-gray-500 dark:text-[#7e7287] hover:bg-gray-100 dark:hover:bg-[#251d3a] hover:text-gray-700 dark:hover:text-[#a89dba]"
                                )}
                              >
                                <Icon className="w-4 h-4" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="right">
                              <p>{option.label}</p>
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
            </div>
          )}

          {/* Items List */}
          <div className="flex-1 px-3 pb-3 overflow-y-auto custom-scrollbar">
            {isCollapsed ? (
              // Collapsed view - just icons, always show the add button
              <div className="space-y-0.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={openAddFavorites}
                      className={clsx(
                        "w-full flex items-center justify-center cursor-pointer transition-all duration-200 rounded-lg",
                        "px-2 py-2 active:scale-95"
                      )}
                      aria-label="Add favorites"
                    >
                      <span className={clsx("relative inline-flex rounded-lg", nudgeActive && "nudge-ring")}>
                        <div className="relative w-8 h-8 flex-shrink-0 flex items-center justify-center border border-gray-300 dark:border-[#3a3152] rounded-lg transition-colors gradient-btn overflow-hidden hover:bg-gray-100 dark:hover:bg-[#251d3a]">
                          <Plus className="w-4 h-4 text-gray-500 dark:text-[#7e7287]" />
                        </div>
                      </span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" sideOffset={12}>
                    <p>Add favorites</p>
                  </TooltipContent>
                </Tooltip>
                {filteredAndSortedItems.map((item) => (
                  <CollapsedFavoriteItem key={`${item.type}-${item.id}`} item={item} />
                ))}
              </div>
            ) : filteredAndSortedItems.length === 0 ? (
              // Expanded view - no items
              <div className="text-center py-8 px-4">
                <p className="text-sm text-gray-500 dark:text-[#7e7287]">
                  {searchQuery ? "No results found" : "No favorites yet"}
                </p>
                {!searchQuery && (
                  <>
                    <p className="text-xs text-gray-400 dark:text-[#635a6e] mt-1 mb-3">
                      Favorite podcasts and speakers to see them here
                    </p>
                    <button
                      onClick={openAddFavorites}
                      className="inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-[#a89dba] border border-gray-300 dark:border-[#3a3152] hover:bg-gray-100 dark:hover:bg-[#251d3a] rounded-md transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add favorites
                    </button>
                  </>
                )}
              </div>
            ) : (
              // Expanded view - with items
              <div className={clsx(
                viewMode === "grid" ? "grid grid-cols-2 gap-2" : "space-y-1"
              )}>
                {filteredAndSortedItems.map((item) => (
                  <ExpandedFavoriteItem 
                    key={`${item.type}-${item.id}`}
                    item={item}
                    viewMode={viewMode}
                    activeFilter={activeFilter}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        )}
      </ClientOnly>
      </div>
    </TooltipProvider>
  );
}
