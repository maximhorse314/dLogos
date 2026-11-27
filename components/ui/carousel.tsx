import * as React from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@radix-ui/react-icons";
import useEmblaCarousel, {
  type UseEmblaCarouselType,
} from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";

import { cn } from "../../utils/utils";
import { Button } from "components/ui/button";

/**
 * `useLayoutEffect` on the client, `useEffect` (a silent no-op substitute) on
 * the server -- React warns on every SSR render that calls the real
 * `useLayoutEffect` directly, and this codebase renders this component on
 * the server for every page that mounts a carousel.
 *
 * The reason it has to be a LAYOUT effect and not a passive one: it decides
 * `currentSlidesToShow`, which is what a wide viewport corrects from the
 * server's single-column default up to 2 or 3. A passive effect commits that
 * correction after the browser has already painted the 1-column layout, so
 * the fix is visibly a reflow. Synchronous-before-paint removes the reflow
 * without removing the correction.
 */
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

type CarouselApi = UseEmblaCarouselType[1];
type UseCarouselParameters = Parameters<typeof useEmblaCarousel>;
type CarouselOptions = UseCarouselParameters[0];
type CarouselPlugin = UseCarouselParameters[1];

type CarouselProps = {
  opts?: CarouselOptions;
  plugins?: CarouselPlugin;
  orientation?: "horizontal" | "vertical";
  setApi?: (api: CarouselApi) => void;
  // Autoplay props
  autoPlay?: boolean;
  autoPlayInterval?: number;
  stopOnInteraction?: boolean;
  stopOnMouseEnter?: boolean;
  // Multi-item props
  slidesToShow?: number;
  slidesToScroll?: number;
  // Responsive breakpoints using Tailwind's breakpoints
  responsive?: {
    sm?: { slidesToShow: number; slidesToScroll: number };
    md?: { slidesToShow: number; slidesToScroll: number };
    lg?: { slidesToShow: number; slidesToScroll: number };
    xl?: { slidesToShow: number; slidesToScroll: number };
    "2xl"?: { slidesToShow: number; slidesToScroll: number };
  };
  // Smooth auto-scroll props
  smoothAutoScroll?: boolean;
  scrollSpeed?: number; // pixels per second
  pauseOnHover?: boolean;
};

type CarouselContextProps = {
  carouselRef: ReturnType<typeof useEmblaCarousel>[0];
  api: ReturnType<typeof useEmblaCarousel>[1];
  scrollPrev: () => void;
  scrollNext: () => void;
  canScrollPrev: boolean;
  canScrollNext: boolean;
  currentSlidesToShow: number;
  currentSlidesToScroll: number;
} & CarouselProps;

const CarouselContext = React.createContext<CarouselContextProps | null>(null);

function useCarousel() {
  const context = React.useContext(CarouselContext);

  if (!context) {
    throw new Error("useCarousel must be used within a <Carousel />");
  }

  return context;
}

const Carousel = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & CarouselProps
>(
  (
    {
      orientation = "horizontal",
      opts,
      setApi,
      plugins,
      className,
      children,
      autoPlay = false,
      autoPlayInterval = 5000,
      stopOnInteraction = false,
      stopOnMouseEnter = true,
      slidesToShow = 1,
      slidesToScroll = 1,
      responsive,
      smoothAutoScroll = false,
      scrollSpeed = 50, // pixels per second
      pauseOnHover = true,
      ...props
    },
    ref
  ) => {
    // Embla options - we handle responsive behavior with our custom logic
    const emblaOptions = React.useMemo(() => {
      return {
        ...opts,
      };
    }, [opts]);

    // Calculate current slides to show for CSS
    const [currentSlidesToShow, setCurrentSlidesToShow] = React.useState(slidesToShow);
    const [currentSlidesToScroll, setCurrentSlidesToScroll] = React.useState(slidesToScroll);

    /*
     * The item width itself is NOT driven by `currentSlidesToShow` (that state
     * only exists client-side, after the layout effect below runs -- so it's
     * always 1 in server-rendered HTML and in any client that never executes
     * JS at all, e.g. a crawler). Instead every breakpoint's slide count is
     * emitted as plain CSS custom-property media queries scoped to this
     * instance, so the browser's CSS engine picks the right width on first
     * paint with zero JS required. `useId` is stable between server and
     * client renders, so this can't produce a hydration mismatch.
     */
    const carouselInstanceId = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const carouselScopeClassName = `carousel-${carouselInstanceId}`;
    const responsiveSlidesCss = React.useMemo(() => {
      const breakpointPx: Record<string, number> = {
        sm: 640,
        md: 768,
        lg: 1024,
        xl: 1280,
        "2xl": 1536,
      };
      let css = `.${carouselScopeClassName}{--dld-carousel-slides:${slidesToShow};}`;
      if (responsive) {
        (Object.keys(breakpointPx) as Array<keyof NonNullable<CarouselProps["responsive"]>>).forEach((bp) => {
          const config = responsive[bp];
          if (config) {
            css += `@media (min-width:${breakpointPx[bp]}px){.${carouselScopeClassName}{--dld-carousel-slides:${config.slidesToShow};}}`;
          }
        });
      }
      return css;
    }, [carouselScopeClassName, slidesToShow, responsive]);

    useIsomorphicLayoutEffect(() => {
      const updateSlidesToShow = () => {
        const width = window.innerWidth;
        let newSlidesToShow = slidesToShow;
        let newSlidesToScroll = slidesToScroll;

        if (responsive) {
          if (width >= 1536 && responsive["2xl"]) {
            newSlidesToShow = responsive["2xl"].slidesToShow;
            newSlidesToScroll = responsive["2xl"].slidesToScroll;
          } else if (width >= 1280 && responsive.xl) {
            newSlidesToShow = responsive.xl.slidesToShow;
            newSlidesToScroll = responsive.xl.slidesToScroll;
          } else if (width >= 1024 && responsive.lg) {
            newSlidesToShow = responsive.lg.slidesToShow;
            newSlidesToScroll = responsive.lg.slidesToScroll;
          } else if (width >= 768 && responsive.md) {
            newSlidesToShow = responsive.md.slidesToShow;
            newSlidesToScroll = responsive.md.slidesToScroll;
          } else if (width >= 640 && responsive.sm) {
            newSlidesToShow = responsive.sm.slidesToShow;
            newSlidesToScroll = responsive.sm.slidesToScroll;
          }
        }

        setCurrentSlidesToShow(newSlidesToShow);
        setCurrentSlidesToScroll(newSlidesToScroll);
      };

      updateSlidesToShow();
      window.addEventListener("resize", updateSlidesToShow);
      return () => window.removeEventListener("resize", updateSlidesToShow);
    }, [slidesToShow, slidesToScroll, responsive]);

    // Create plugins array with autoplay if enabled
    const allPlugins = React.useMemo(() => {
      const pluginArray = plugins ? [...plugins] : [];
      
      if (autoPlay) {
        pluginArray.push(
          Autoplay({
            delay: autoPlayInterval,
            stopOnInteraction,
            stopOnMouseEnter,
          })
        );
      }
      
      return pluginArray;
    }, [autoPlay, autoPlayInterval, stopOnInteraction, stopOnMouseEnter, plugins]);

    const [carouselRef, api] = useEmblaCarousel(
      {
        ...emblaOptions,
        axis: orientation === "horizontal" ? "x" : "y",
      },
      allPlugins
    );
    const [canScrollPrev, setCanScrollPrev] = React.useState(false);
    const [canScrollNext, setCanScrollNext] = React.useState(false);

    const onSelect = React.useCallback((api: CarouselApi) => {
      if (!api) {
        return;
      }

      setCanScrollPrev(api.canScrollPrev());
      setCanScrollNext(api.canScrollNext());
    }, []);

    const scrollPrev = React.useCallback(() => {
      if (api) {
        const currentIndex = api.selectedScrollSnap();
        const newIndex = Math.max(0, currentIndex - currentSlidesToScroll);
        api.scrollTo(newIndex);
      }
    }, [api, currentSlidesToScroll]);

    const scrollNext = React.useCallback(() => {
      if (api) {
        const currentIndex = api.selectedScrollSnap();
        const maxIndex = api.scrollSnapList().length - 1;
        const newIndex = Math.min(maxIndex, currentIndex + currentSlidesToScroll);
        api.scrollTo(newIndex);
      }
    }, [api, currentSlidesToScroll]);

    const handleKeyDown = React.useCallback(
      (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          scrollPrev();
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          scrollNext();
        }
      },
      [scrollPrev, scrollNext]
    );

    React.useEffect(() => {
      if (!api || !setApi) {
        return;
      }

      setApi(api);
    }, [api, setApi]);

    // Smooth auto-scroll implementation
    const smoothScrollRef = React.useRef<number | null>(null);
    const isHoveredRef = React.useRef(false);

    React.useEffect(() => {
      if (!smoothAutoScroll || !api) return;

      let animationId: number;
      let startTime: number | undefined;
      let isUserInteracting = false;
      const scrollSpeedPxPerSecond = scrollSpeed;

      // Track user interactions to pause smooth scroll
      const handleUserInteraction = () => {
        isUserInteracting = true;
        const container = api.containerNode();
        if (container) {
          container.style.transform = "";
        }
        // Resume after a delay
        setTimeout(() => {
          isUserInteracting = false;
          startTime = undefined; // Reset to restart smooth scroll
        }, 2000);
      };

      // Listen for user interactions
      const container = api.containerNode();
      if (container) {
        container.addEventListener("click", handleUserInteraction);
        container.addEventListener("touchstart", handleUserInteraction);
      }

      const startSmoothScroll = () => {
        if (!container) return;

        const animate = (currentTime: number) => {
          if (!startTime) startTime = currentTime;
          
          // Pause if hovered or user is interacting
          if (isHoveredRef.current || isUserInteracting) {
            startTime = currentTime; // Reset start time when paused
            animationId = requestAnimationFrame(animate);
            return;
          }

          const elapsed = currentTime - startTime;
          const scrollDistance = (scrollSpeedPxPerSecond * elapsed) / 1000;
          
          // Get the total scrollable width (including duplicated content for seamless loop)
          const slideWidth = container.scrollWidth / 2; // Assuming content is duplicated
          const totalScrollDistance = slideWidth;
          
          // Use modulo to create seamless loop
          const loopedDistance = scrollDistance % totalScrollDistance;
          
          // Apply smooth scroll using CSS transform
          container.style.transform = `translateX(-${loopedDistance}px)`;
          
          animationId = requestAnimationFrame(animate);
        };

        animationId = requestAnimationFrame(animate);
      };

      // Start after a short delay to ensure carousel is ready
      const timer = setTimeout(startSmoothScroll, 1000);

      const stopSmoothScroll = () => {
        clearTimeout(timer);
        if (animationId) {
          cancelAnimationFrame(animationId);
        }
        // Reset transform
        if (container) {
          container.style.transform = "";
          container.removeEventListener("click", handleUserInteraction);
          container.removeEventListener("touchstart", handleUserInteraction);
        }
      };

      return stopSmoothScroll;
    }, [smoothAutoScroll, api, scrollSpeed]);

    // Handle hover pause
    React.useEffect(() => {
      if (!smoothAutoScroll || !api) return;

      const handleMouseEnter = () => {
        if (pauseOnHover) {
          isHoveredRef.current = true;
        }
      };

      const handleMouseLeave = () => {
        if (pauseOnHover) {
          isHoveredRef.current = false;
        }
      };

      const container = api.containerNode();
      container.addEventListener("mouseenter", handleMouseEnter);
      container.addEventListener("mouseleave", handleMouseLeave);

      return () => {
        container.removeEventListener("mouseenter", handleMouseEnter);
        container.removeEventListener("mouseleave", handleMouseLeave);
      };
    }, [smoothAutoScroll, api, pauseOnHover]);

    React.useEffect(() => {
      if (!api) {
        return;
      }

      onSelect(api);
      api.on("reInit", onSelect);
      api.on("select", onSelect);

      return () => {
        api?.off("select", onSelect);
      };
    }, [api, onSelect]);

    return (
      <CarouselContext.Provider
        value={{
          carouselRef,
          api: api,
          opts,
          orientation:
            orientation || (opts?.axis === "y" ? "vertical" : "horizontal"),
          scrollPrev,
          scrollNext,
          canScrollPrev,
          canScrollNext,
          currentSlidesToShow,
          currentSlidesToScroll,
          slidesToShow,
          slidesToScroll,
          responsive,
        }}
      >
        <div
          ref={ref}
          onKeyDownCapture={handleKeyDown}
          /*
           * NOT gated on Embla having mounted. It used to render opacity-0
           * until an effect flipped it, on the reasoning that Embla's own
           * init could jitter the layout into place. That gate hid every
           * carousel on this site from the server-rendered HTML: nothing
           * that doesn't run our JS -- a crawler, a Lighthouse first paint,
           * a slow hydration -- ever saw content that was already correct
           * and already on the page. The actual jitter risk (a wide
           * viewport's `responsive` slide count correcting up from the
           * server's single-column default) is handled above by running
           * that correction in a LAYOUT effect, before paint, instead of
           * hiding the whole carousel until some effect somewhere runs.
           */
          className={cn("relative", carouselScopeClassName, className)}
          role="region"
          aria-roledescription="carousel"
          {...props}
        >
          <style>{responsiveSlidesCss}</style>
          {children}
        </div>
      </CarouselContext.Provider>
    );
  }
);
Carousel.displayName = "Carousel";

const CarouselContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const { carouselRef, orientation } = useCarousel();

  return (
    <div ref={carouselRef} className="overflow-hidden">
      <div
        ref={ref}
        className={cn(
          "flex",
          orientation === "horizontal" ? "-ml-4" : "-mt-4 flex-col",
          className
        )}
        {...props}
      />
    </div>
  );
});
CarouselContent.displayName = "CarouselContent";

const CarouselItem = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, style, ...props }, ref) => {
  const { orientation } = useCarousel();

  // Width comes from the `--dld-carousel-slides` custom property the
  // Carousel root sets (see its responsiveSlidesCss) so it's correct on
  // first paint, without JS.
  const itemWidth = "calc(100% / var(--dld-carousel-slides, 1))";

  return (
    <div
      ref={ref}
      role="group"
      aria-roledescription="slide"
      className={cn(
        "min-w-0 shrink-0 grow-0",
        orientation === "horizontal" ? "pl-4" : "pt-4",
        className
      )}
      style={{
        flexBasis: itemWidth,
        maxWidth: itemWidth,
        ...style,
      }}
      {...props}
    />
  );
});
CarouselItem.displayName = "CarouselItem";

const CarouselPrevious = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>(({ className, variant = "outline", size = "icon", ...props }, ref) => {
  const { orientation, scrollPrev, canScrollPrev } = useCarousel();

  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      className={cn(
        "absolute  h-8 w-8 rounded-full",
        orientation === "horizontal"
          ? "-left-12 top-1/2 -translate-y-1/2"
          : "-top-12 left-1/2 -translate-x-1/2 rotate-90",
        className
      )}
      disabled={!canScrollPrev}
      onClick={scrollPrev}
      {...props}
    >
      <ArrowLeftIcon className="h-4 w-4" />
      <span className="sr-only">Previous slide</span>
    </Button>
  );
});
CarouselPrevious.displayName = "CarouselPrevious";

const CarouselNext = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button>
>(({ className, variant = "outline", size = "icon", ...props }, ref) => {
  const { orientation, scrollNext, canScrollNext } = useCarousel();

  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      className={cn(
        "absolute h-8 w-8 rounded-full",
        orientation === "horizontal"
          ? "-right-12 top-1/2 -translate-y-1/2"
          : "-bottom-12 left-1/2 -translate-x-1/2 rotate-90",
        className
      )}
      disabled={!canScrollNext}
      onClick={scrollNext}
      {...props}
    >
      <ArrowRightIcon className="h-4 w-4" />
      <span className="sr-only">Next slide</span>
    </Button>
  );
});
CarouselNext.displayName = "CarouselNext";

const CarouselDots = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & {
    activeClassName?: string;
    inactiveClassName?: string;
    maxDots?: number;
    /**
     * Total slide count, when the caller already knows it (it's rendering the
     * `<CarouselItem>`s from an array it holds). Optional and purely additive:
     * without it, `count` starts at 0 and this component renders nothing until
     * Embla's mount effect below computes the real value, which is what makes
     * the whole control strip (~64px: two 40px arrows + dots) pop in after
     * hydration on every server-rendered carousel. With it, the dot count for
     * the CURRENT `currentSlidesToScroll` is known synchronously, so this
     * renders its final shape on the server and first paint; the effect still
     * runs and corrects `count`/`current` from Embla once it mounts, so a
     * responsive slidesToShow change after mount is still picked up.
     */
    slideCount?: number;
  }
>(({
  className,
  activeClassName,
  inactiveClassName,
  maxDots,
  slideCount,
  ...props
}, ref) => {
  const { api, currentSlidesToShow, currentSlidesToScroll, scrollPrev, scrollNext, canScrollPrev, canScrollNext } = useCarousel();
  // Computed once, as a useState initializer — React ignores this argument on
  // re-renders, so it only seeds the INITIAL (server + first paint) count. The
  // Embla effect below is what stays authoritative afterward, including
  // reacting to currentSlidesToScroll changing post-mount.
  const [current, setCurrent] = React.useState(() => (slideCount ? 1 : 0));
  const [count, setCount] = React.useState(() => {
    if (slideCount == null) return 0;
    const dotsCount = Math.ceil(slideCount / currentSlidesToScroll);
    return maxDots ? Math.min(dotsCount, maxDots) : dotsCount;
  });

  React.useEffect(() => {
    if (!api) {
      return;
    }

    // Calculate dots based on how many slide groups we have
    const totalSlides = api.scrollSnapList().length;

    // When slidesToScroll equals slidesToShow, we move by full pages
    // When slidesToScroll is less than slidesToShow, we move by partial pages
    const dotsCount = Math.ceil(totalSlides / currentSlidesToScroll);

    // Limit to maxDots if specified
    const finalCount = maxDots ? Math.min(dotsCount, maxDots) : dotsCount;

    setCount(finalCount);
    setCurrent(Math.floor(api.selectedScrollSnap() / currentSlidesToScroll) + 1);

    api.on("select", () => {
      setCurrent(Math.floor(api.selectedScrollSnap() / currentSlidesToScroll) + 1);
    });
  }, [api, currentSlidesToScroll, currentSlidesToShow, maxDots]);

  // Don't show navigation if there's only one page
  if (count <= 1) {
    return null;
  }

  return (
    <div
      ref={ref}
      className={cn(
        "flex items-center justify-center gap-4 mt-6",
        className
      )}
      {...props}
    >
      {/* Left Arrow */}
      <button
        onClick={scrollPrev}
        disabled={!canScrollPrev}
        className="w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
        aria-label="Previous"
      >
        <ArrowLeftIcon className="w-5 h-5 text-gray-700 dark:text-white" />
      </button>

      {/* Dots */}
      <div className="flex items-center gap-2">
        {Array.from({ length: count }).map((_, index) => (
          <button
            key={index}
            className={cn(
              "transition-all duration-300 rounded-full",
              index === current - 1
                ? cn("w-3 h-3 bg-purple-500 dark:bg-purple-400", activeClassName)
                : cn("w-2.5 h-2.5 bg-gray-300 dark:bg-white/30 hover:bg-gray-400 dark:hover:bg-white/50", inactiveClassName)
            )}
            onClick={() => api?.scrollTo(index * currentSlidesToScroll)}
            aria-label={`Go to slide group ${index + 1}`}
          />
        ))}
      </div>

      {/* Right Arrow */}
      <button
        onClick={scrollNext}
        disabled={!canScrollNext}
        className="w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all shadow-sm"
        aria-label="Next"
      >
        <ArrowRightIcon className="w-5 h-5 text-gray-700 dark:text-white" />
      </button>
    </div>
  );
});
CarouselDots.displayName = "CarouselDots";

// Custom hook for easier carousel usage
const useCarouselMultiItem = () => {
  const { 
    api, 
    currentSlidesToShow, 
    currentSlidesToScroll,
    canScrollPrev,
    canScrollNext,
    scrollPrev,
    scrollNext
  } = useCarousel();

  return {
    api,
    currentSlidesToShow,
    currentSlidesToScroll,
    canScrollPrev,
    canScrollNext,
    scrollPrev,
    scrollNext,
  };
};

export {
  type CarouselApi,
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
  CarouselDots,
  useCarousel,
  useCarouselMultiItem,
};
