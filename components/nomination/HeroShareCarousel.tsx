"use client";

import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import Image from "next/image";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselDots,
} from "@/components/ui/carousel";
import { buildSlideShareUrl } from "@/lib/share-templates/heroCarousel";
import { useShare } from "@/hooks/useShare";

export interface HeroShareSlide {
  slot: number;
  imageUrl: string;
}

interface Props {
  slides: HeroShareSlide[];
  podcastSlug: string;
  xHandle: string;
  /** Viewer's invite code when they've already voted; threads ?ref= into copies. */
  viewerRefCode?: string | null;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

export function HeroShareCarousel({ slides, podcastSlug, xHandle, viewerRefCode }: Props) {
  const reduced = usePrefersReducedMotion();
  const single = slides.length === 1;

  // Which slide's template URL we're sharing. The chokepoint binds one URL, so we
  // set the active slot (synchronously) right before sharing.
  const [activeSlot, setActiveSlot] = useState<number>(slides[0]?.slot ?? 0);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://dlogos.xyz";
  const shareUrl = useMemo(
    () => buildSlideShareUrl(origin, podcastSlug, xHandle, activeSlot, viewerRefCode),
    [origin, podcastSlug, xHandle, activeSlot, viewerRefCode],
  );

  const { share, canNativeShare } = useShare({
    target: {
      kind: "guest",
      podcastId: "unknown",
      nomineeXHandle: xHandle?.startsWith("@") ? xHandle : `@${xHandle}`,
      podcastSlug,
      inviteCode: viewerRefCode ?? undefined,
    },
    surface: "hero_share_carousel",
    url: shareUrl,
  });

  async function shareSlide(slot: number) {
    // Point the bound URL at the clicked slide before sharing.
    flushSync(() => setActiveSlot(slot));
    // Native sheet when available, else copy the link — the chokepoint does both.
    const platform = canNativeShare ? "native" : "copy_link";
    await share(platform, { slot });
    if (platform === "copy_link") toast.success("Link copied");
  }

  return (
    <div className="pt-8 pb-0 -mb-6">
      <Carousel
        opts={{ loop: !single, align: "center" }}
        autoPlay={!single && !reduced}
        autoPlayInterval={6000}
        stopOnMouseEnter
        className="w-full max-w-2xl mx-auto"
      >
        <CarouselContent className="-ml-0">
          {slides.map((slide, index) => (
            <CarouselItem key={slide.slot} className="pl-0 basis-full">
              <button
                type="button"
                onClick={() => shareSlide(slide.slot)}
                aria-label="Share this template"
                className="group relative block w-full rounded-xl overflow-hidden border border-gray-200 dark:border-white/10 bg-gray-900 cursor-pointer"
                style={{ aspectRatio: "1200 / 630" }}
              >
                <Image
                  src={slide.imageUrl}
                  alt={`Share template ${slide.slot}`}
                  fill
                  sizes="(min-width: 672px) 672px, 100vw"
                  priority={index === 0}
                  loading={index === 0 ? undefined : "lazy"}
                  className="object-cover"
                  draggable={false}
                />
                <span className="absolute top-2 right-2 z-10 h-9 w-9 rounded-lg flex items-center justify-center bg-black/60 group-hover:bg-black/80 border border-white/20 backdrop-blur transition-colors">
                  <Share2 className="h-4 w-4 text-white" />
                </span>
              </button>
            </CarouselItem>
          ))}
        </CarouselContent>
        {/* Manual nav (dots + arrows) is a desktop affordance — hidden on
            mobile, where the carousel still auto-rotates and is swipeable. */}
        {!single && (
          <div className="hidden md:block">
            {/* slideCount lets this render its final shape (arrows + dots) on
                the server and first paint instead of popping in ~64px after
                Embla mounts — we already know how many slides there are. */}
            <CarouselDots className="mt-3" slideCount={slides.length} />
          </div>
        )}
      </Carousel>
    </div>
  );
}
