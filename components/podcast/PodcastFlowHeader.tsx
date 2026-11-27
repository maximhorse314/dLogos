import { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { Text } from "@/components/ui/atoms/typography/Text";
import { MultiStepProgress, SubStep } from "@/components/ui/molecules/multi-step-progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { HelpCircle, CheckCircle } from "lucide-react";
import { cn, getHighResTwitterAvatar, generateDisplayName } from "@/utils/utils";
import { useSidebar } from "@/contexts/SidebarContext";
import type { UserIdentity } from "@/interfaces/petition";

export type FlowStep = "vote" | "ask" | "rally";

interface PodcastData {
  name: string;
  image_url?: string;
}

interface PodcastFlowHeaderProps {
  currentStep: FlowStep;
  description: string | React.ReactNode;
  /** For Vote step: is the vote completed? */
  voteCompleted?: boolean;
  /** For Ask step: is the ask completed? */
  askCompleted?: boolean;
  /** For Rally step: is the rally completed? */
  rallyCompleted?: boolean;
  /** Optional sub-steps to show below the main progress */
  subSteps?: SubStep[];
  /** Bottom margin class - defaults to mb-6 */
  className?: string;
  /** Callback when a step is clicked. Receives the step name. */
  onStepClick?: (step: FlowStep) => void;
  /** When true, allows clicking on steps ahead of current step for forward navigation (only when current step is completed) */
  allowForwardNavigation?: boolean;
  /** Selected speaker data for sticky header display */
  selectedSpeaker?: UserIdentity | null;
  /** Selected podcast data for sticky header display */
  selectedPodcast?: PodcastData | null;
  /** H1 header title that displays at the top */
  title?: string;
}

// Fixed height for the compact sticky header (py-3 = 24px padding + ~32px content)
const STICKY_HEADER_HEIGHT = 56;

export function PodcastFlowHeader({
  currentStep,
  description,
  voteCompleted = false,
  askCompleted = false,
  rallyCompleted = false,
  subSteps,
  className,
  onStepClick,
  allowForwardNavigation = false,
  selectedSpeaker,
  selectedPodcast,
  title,
}: PodcastFlowHeaderProps) {
  const [isSticky, setIsSticky] = useState(false);
  const [isAppShellEnabled, setIsAppShellEnabled] = useState(false);
  const [scrollEl, setScrollEl] = useState<HTMLElement | Window | null>(null);
  const { isCollapsed } = useSidebar();
  
  // Track if we've transitioned at least once (for initial render without animation)
  const hasTransitioned = useRef(false);
  const prevIsSticky = useRef(false);

  // Check if app shell is enabled (user is logged in with sidebar)
  useEffect(() => {
    const checkAppShell = () => {
      if (typeof document !== "undefined") {
        setIsAppShellEnabled(document.body.hasAttribute("app-shell-enabled"));
      }
    };
    
    checkAppShell();
    
    // Use MutationObserver to detect changes to the body attribute
    const observer = new MutationObserver(checkAppShell);
    observer.observe(document.body, { attributes: true, attributeFilter: ["app-shell-enabled"] });
    
    return () => observer.disconnect();
  }, []);

  // Resolve scroll container (AppShell main or window)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isAppShellEnabled) {
      const mainEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
      setScrollEl(mainEl || window);
    } else {
      setScrollEl(window);
    }
  }, [isAppShellEnabled]);

  // Handle scroll detection for sticky behavior
  const handleScroll = useCallback(
    (target: HTMLElement | Window) => {
      // Trigger sticky header after scrolling 150px
      const scrollThreshold = 150;
      const offset =
        target instanceof Window
          ? target.scrollY
          : target.scrollTop;
      
      const shouldBeSticky = offset > scrollThreshold;
      
      setIsSticky(prev => {
        if (prev !== shouldBeSticky) {
          hasTransitioned.current = true;
        }
        prevIsSticky.current = prev;
        return shouldBeSticky;
      });
    },
    []
  );

  useEffect(() => {
    if (!scrollEl) return;

    const onScroll = () => handleScroll(scrollEl);
    onScroll(); // initialize state

    if (scrollEl instanceof Window) {
      scrollEl.addEventListener("scroll", onScroll, { passive: true });
      return () => scrollEl.removeEventListener("scroll", onScroll);
    } else {
      scrollEl.addEventListener("scroll", onScroll, { passive: true });
      return () => scrollEl.removeEventListener("scroll", onScroll);
    }
  }, [scrollEl, handleScroll]);

  // Map step indices to step names
  const stepNames: FlowStep[] = ["vote", "ask", "rally"];

  // Determine step states based on current step
  const steps = [
    {
      label: "Vote",
      completed: currentStep === "vote" ? voteCompleted : true,
      active: currentStep === "vote",
    },
    {
      label: "Ask",
      completed: currentStep === "rally" ? true : askCompleted,
      active: currentStep === "ask",
    },
    {
      label: "Rally",
      completed: rallyCompleted,
      active: currentStep === "rally",
    },
  ];

  const handleStepClick = onStepClick
    ? (stepIndex: number) => {
        onStepClick(stepNames[stepIndex]);
      }
    : undefined;

  // Check if both speaker and podcast are selected
  const hasSpeaker = !!selectedSpeaker;
  const hasPodcast = !!selectedPodcast;

  // Compact header content (inline JSX, not a component to avoid reconciliation issues)
  const compactHeaderContent = (
    <div className="flex items-center justify-between gap-4">
      {/* Left side: Speaker → Podcast or placeholders */}
      <div className="flex items-center gap-2 min-w-0">
        {/* Speaker Avatar or Placeholder */}
        {hasSpeaker ? (
          <div className="flex items-center gap-2">
            <Avatar className="w-8 h-8 ring-2 ring-dld-gold2/50">
              <AvatarImage
                src={getHighResTwitterAvatar(selectedSpeaker?.image_url || "") || undefined}
                alt={generateDisplayName(selectedSpeaker)}
              />
              <AvatarFallback className="bg-gradient-to-br from-dld-gold1 to-dld-gold6 text-white text-xs font-bold">
                {generateDisplayName(selectedSpeaker)?.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white hidden sm:block">
              {generateDisplayName(selectedSpeaker)}
            </Text>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
              <HelpCircle className="w-4 h-4 text-gray-400 dark:text-gray-500" />
            </div>
            <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 hidden sm:block">
              Speaker
            </Text>
          </div>
        )}

        {/* Arrow */}
        <BlinkerArrow size="sm" duration={4000} className="shrink-0" />

        {/* Podcast Avatar or Placeholder */}
        {hasPodcast ? (
          <div className="flex items-center gap-2">
            {selectedPodcast?.image_url ? (
              <Image
                src={selectedPodcast.image_url}
                alt={selectedPodcast?.name || "Podcast"}
                width={32}
                height={32}
                className="w-8 h-8 rounded-lg object-cover ring-2 ring-gray-200 dark:ring-gray-700"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gray-700 to-gray-800 flex items-center justify-center text-xs font-bold text-white ring-2 ring-gray-200 dark:ring-gray-700">
                {selectedPodcast?.name?.slice(0, 2).toUpperCase()}
              </div>
            )}
            <Text variant="bodyS" className="font-medium text-gray-900 dark:text-white hidden sm:block">
              {selectedPodcast?.name}
            </Text>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
              <HelpCircle className="w-4 h-4 text-gray-400 dark:text-gray-500" />
            </div>
            <Text variant="bodyS" className="text-gray-400 dark:text-gray-500 hidden sm:block">
              Podcast
            </Text>
          </div>
        )}
      </div>

      {/* Right side: Steps (main steps only, no substeps) */}
      <div className="flex items-center gap-0 shrink-0">
        {steps.map((step, index) => {
          // Find active step index
          const activeStepIndex = steps.findIndex(s => s.active);
          
          // Clickable if: completed step OR (forward nav enabled AND not the current active step)
          const isClickable = handleStepClick && (
            step.completed || 
            (allowForwardNavigation && index !== activeStepIndex)
          );
          
          return (
            <div key={step.label} className="flex items-center">
              <button
                type="button"
                onClick={() => handleStepClick && handleStepClick(index)}
                disabled={!isClickable}
                className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                  step.completed
                    ? "bg-green-500 text-white"
                    : step.active
                      ? "bg-primary text-primary-foreground animate-step-pulse"
                      : "bg-primary/20 text-primary/50",
                  isClickable && "cursor-pointer hover:bg-primary hover:scale-105",
                  !isClickable && "cursor-default"
                )}
              >
                {step.completed ? <CheckCircle className="w-3.5 h-3.5" /> : index + 1}
              </button>
              <Text 
                variant="bodyXS" 
                className={cn(
                  "ml-1.5 font-medium hidden sm:inline",
                  step.active || step.completed 
                    ? "text-foreground" 
                    : "text-muted-foreground"
                )}
              >
                {step.label}
              </Text>
              {index < steps.length - 1 && (
                <div className={cn(
                  "w-6 sm:w-10 h-0.5 mx-1.5 sm:mx-2 rounded-full transition-colors",
                  step.completed ? "bg-green-500" : "bg-primary/20"
                )} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {/* Spacer to prevent content jump - uses fixed height for predictable behavior */}
      <div 
        className={cn(
          "will-change-[height]",
          // Only animate after first transition to avoid initial flash
          hasTransitioned.current && "transition-[height] duration-200 ease-out"
        )}
        style={{ height: isSticky ? STICKY_HEADER_HEIGHT : 0 }} 
      />

      {/* Sticky Header Bar - always fixed position, animated via transform */}
      <div
        className={cn(
          "fixed right-0 left-0 z-30 will-change-transform",
          // Position below TopNavbar (h-14 = 56px) on desktop when app shell is enabled
          isAppShellEnabled ? "top-0 md:top-14" : "top-0",
          // Account for sidebar width on desktop when app shell is enabled
          isAppShellEnabled && (isCollapsed ? "md:left-16" : "md:left-64"),
          // Transition for transform and opacity
          "transition-[transform,opacity] duration-200 ease-out",
          // When sticky: visible and in place
          isSticky ? [
            "translate-y-0 opacity-100",
            "bg-white/95 dark:bg-gray-950/95 backdrop-blur-md",
            "border-b border-gray-200 dark:border-gray-800 shadow-sm",
            "py-3"
          ] : [
            // When not sticky: slide up and fade out
            "-translate-y-full opacity-0 pointer-events-none"
          ]
        )}
      >
        <div className={cn(
          "px-4 sm:px-6 lg:px-8",
          !isAppShellEnabled && "max-w-7xl mx-auto"
        )}>
          {compactHeaderContent}
        </div>
      </div>

      {/* Default non-sticky layout - always in document flow */}
      <div className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 ${className || "mb-6"}`}>
        <div>
          <Text variant="h2" className="text-gray-900 dark:text-white mb-1 max-md:text-3xl">
            {title || "Shape the next epic dialogue"}
          </Text>
          <Text variant="bodyM" className="text-gray-600 dark:text-gray-400 max-md:text-lg">
            {description}
          </Text>
        </div>

        
      </div>
    </>
  );
}
