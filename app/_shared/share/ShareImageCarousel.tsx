"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from "@radix-ui/react-icons";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/utils/utils";
import { Bone } from "@/app/_shared/primitives/SectionSkeleton";
import { Carousel, CarouselContent, CarouselItem, type CarouselApi, useCarouselMultiItem } from "@/components/ui/carousel";
import { shareImageEntry, shareImageUrl, shareLinkToken, type ShareImageRequest } from "@/lib/share-templates/registry";
import { probeShareImage, waitForShareImage } from "@/lib/share-templates/probe";
import type { CandidateData } from "@/lib/share-templates/shared/types";
import { shareImageAction } from "./shareImageActions";
import { useCardTheme } from "./useCardTheme";

/**
 * THE SHARE-IMAGE CAROUSEL: every surface that shows share images (the nomination page's
 * "Share this nomination", the podcast and speaker share sections, the share dialogs, the rally
 * deck, Spin's and Swipe's decks, the episode moment) shows them here, as plain images.
 *
 * A slide is a registry image (its address is deterministic: `shareImageUrl(request)`, slugs
 * only) or a finished file (an uploaded custom card). Its fallback is the skeleton. A registry
 * image that is missing calls ONE Server Action (`shareImageAction`: the server draws it if it is
 * missing, fire and forget) and polls storage on the shared backoff (`waitForShareImage`); the
 * skeleton stays until the image loads. At the backoff's cap the slide keeps its skeleton and a
 * tap tries again. A slide is loaded only once it has been on screen, so opening a carousel asks
 * for its first slide only. Nothing here draws or uploads.
 *
 * One exception draws in the browser: a LIVE EDITING preview (`preview`, e.g. Spin's "Your comment"
 * card while the words are the fan's own, unsaved): drawn on a canvas from the same template code
 * (`lib/share-templates/render.ts`, loaded on demand), never uploaded. A preview slide that also
 * names its stored image (`request`) asks for it the same way, so the link can name it once it exists.
 *
 * `themed`: the fan's light/dark pick (`useCardTheme`, shared with every deck) picks the look of
 * each slide that has a dark twin, with a moon/sun button over the carousel.
 */

export interface ShareSlide {
  /** Stable per slide. */
  key: string;
  /** A registry image, in light (a `themed` carousel shows its dark twin when picked). */
  request?: ShareImageRequest;
  /** Or a finished file: an uploaded custom card. */
  src?: string;
  /** Or a live editing preview, drawn here (its stored twin, if any, is `request`). */
  preview?: CandidateData;
  /** Or the `?t=` a link carries for a finished file (`c3`); a registry image's comes from the registry. */
  token?: string | null;
  alt: string;
  /** Names the downloaded file; no download without it. */
  filename?: string;
}

/** The slide on screen, as the link around the carousel needs it. */
export interface ShownSlide {
  index: number;
  slide: ShareSlide;
  /** Its image has loaded (it exists): only then may a link name it. */
  ready: boolean;
  /** The `?t=` for the image on screen (its look included), or null for a bare link. */
  token: string | null;
}

/** A slide's request in the look on screen: the dark twin only where the entry has one. */
export function themedRequest(request: ShareImageRequest, dark: boolean): ShareImageRequest {
  return dark && shareImageEntry(request.image).dark ? { ...request, theme: "dark" } : request;
}

/** Supabase's `?download=` sends the object as an attachment, so cross-origin `download` limits do not matter. */
export function shareImageDownloadHref(url: string, filename: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(filename)}`;
}

const ASPECT = { aspectRatio: "1200 / 630" } as const;
const BOX = "relative w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-dld-white/10 dark:bg-white/[0.02]";
const BUTTON =
  "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-150 bg-black hover:bg-gray-800 border border-white/20 disabled:opacity-25 disabled:cursor-not-allowed";

/** The card's shape (a face and two lines), the size of the card. No spinner, no message. */
export function ShareImageSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn(BOX, className)} style={ASPECT} data-share-card-state="pending" aria-hidden>
      <SkeletonFace />
    </div>
  );
}

function SkeletonFace() {
  return (
    <>
      <Bone className="absolute inset-0 rounded-none" />
      <div className="absolute inset-0 flex items-center gap-[5%] px-[7%]">
        <Bone className="aspect-square w-[22%] flex-none rounded-full" />
        <div className="flex flex-1 flex-col gap-3">
          <Bone className="h-3 w-4/5 rounded-full" />
          <Bone className="h-3 w-3/5 rounded-full" />
          <Bone className="mt-2 h-2 w-2/5 rounded-full" />
        </div>
      </div>
    </>
  );
}

type Phase = "load" | "wait" | "stalled";

/**
 * One slide: the skeleton, the image over it once it loads. A registry image that is missing is
 * asked for once and polled; at the cap (or for a finished file that did not load) a tap retries.
 * Keyed by its URL, so a new look starts clean.
 */
function Slide({ url, request, alt, sizes, onLoaded }: { url: string | null; request?: ShareImageRequest; alt: string; sizes: string; onLoaded: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>("load");
  const [loaded, setLoaded] = useState(false);
  const polling = useRef<AbortController | null>(null);
  useEffect(() => () => polling.current?.abort(), []);

  const missing = async () => {
    if (!request || !url || attempt > 0) return setPhase("stalled");
    setPhase("wait");
    const ctrl = new AbortController();
    polling.current = ctrl;
    // Fire and forget on the server; the answer only says whether there is anything to draw.
    const asked = await shareImageAction(request).catch(() => null);
    const ok = !!asked?.success && (await waitForShareImage(url, { signal: ctrl.signal }));
    if (ctrl.signal.aborted) return;
    if (!ok) return setPhase("stalled");
    setAttempt((n) => n + 1);
    setPhase("load");
  };

  const retry = () => {
    setAttempt(0);
    setPhase("load");
    setLoaded(false);
  };

  // A reload after the wait names a fresh URL: the browser kept the miss for the bare one.
  const src = url && phase === "load" ? (attempt ? `${url}${url.includes("?") ? "&" : "?"}r=${attempt}` : url) : null;
  return (
    <div className={BOX} style={ASPECT} data-share-card-state={loaded ? "ready" : "pending"}>
      {!loaded ? <SkeletonFace /> : null}
      {src ? (
        <Image
          key={src}
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          className={cn("object-cover transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
          draggable={false}
          onLoad={() => {
            setLoaded(true);
            onLoaded();
          }}
          onError={() => void missing()}
        />
      ) : null}
      {phase === "stalled" ? (
        <button type="button" onClick={retry} className="absolute inset-0 cursor-pointer" aria-label={`Load ${alt} again`} data-share-card-retry />
      ) : null}
    </div>
  );
}

/**
 * A live editing preview: drawn on a canvas in this tab (the renderer loads on demand). When it also
 * names a stored image, that image is asked for and polled in the background: `onLoaded` fires once
 * it exists, so the link may name it.
 */
function PreviewSlide({ item, dark, request, alt, onDrawn, onLoaded }: { item: CandidateData; dark: boolean; request?: ShareImageRequest; alt: string; onDrawn: (src: string) => void; onLoaded: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  // By value: the caller builds a fresh item and request each render.
  const latest = useRef({ item, request, onDrawn, onLoaded });
  useEffect(() => {
    latest.current = { item, request, onDrawn, onLoaded };
  });
  const itemKey = JSON.stringify(item);
  const url = request ? shareImageUrl(request) : null;
  useEffect(() => {
    let live = true;
    void import("@/lib/share-templates/render").then(async ({ renderCandidate }) => {
      const canvas = document.createElement("canvas");
      await renderCandidate(canvas, latest.current.item, dark ? "dark" : "light");
      if (!live) return;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
      setSrc(dataUrl);
      latest.current.onDrawn(dataUrl);
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, [itemKey, dark]);
  useEffect(() => {
    const req = latest.current.request;
    if (!req || !url) return;
    const ctrl = new AbortController();
    void (async () => {
      if ((await probeShareImage(url)) !== "exists") {
        const asked = await shareImageAction(req).catch(() => null);
        if (!asked?.success || !(await waitForShareImage(url, { signal: ctrl.signal }))) return;
      }
      if (!ctrl.signal.aborted) latest.current.onLoaded();
    })();
    return () => ctrl.abort();
  }, [url]);
  return (
    <div className={BOX} style={ASPECT} data-share-card-state={src ? "ready" : "pending"}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- a canvas-drawn data: URL, already at output size
        <img src={src} alt={alt} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      ) : (
        <SkeletonFace />
      )}
    </div>
  );
}

function Controls({ download, onDownload, theme }: { download: { href: string; filename: string } | null; onDownload?: () => void; theme: { dark: boolean; toggle: () => void } | null }) {
  const { scrollPrev, scrollNext, canScrollPrev, canScrollNext } = useCarouselMultiItem();
  const multi = canScrollPrev || canScrollNext;
  return (
    <div className="absolute bottom-3 right-3 z-10 flex gap-1.5">
      {theme ? (
        <button type="button" onClick={theme.toggle} aria-label={theme.dark ? "Show the light card" : "Show the dark card"} className={BUTTON} data-share-card-theme={theme.dark ? "dark" : "light"}>
          {theme.dark ? <Sun className="h-4 w-4 text-white" aria-hidden /> : <Moon className="h-4 w-4 text-white" aria-hidden />}
        </button>
      ) : null}
      {download ? (
        <a href={download.href} download={download.filename} onClick={onDownload} aria-label="Download image" title="Download image" className={BUTTON}>
          <DownloadIcon className="h-4 w-4 text-white" />
        </a>
      ) : null}
      {multi ? (
        <>
          <button type="button" onClick={scrollPrev} disabled={!canScrollPrev} aria-label="Previous card" className={BUTTON}>
            <ChevronLeftIcon className="h-4 w-4 text-white" />
          </button>
          <button type="button" onClick={scrollNext} disabled={!canScrollNext} aria-label="Next card" className={BUTTON}>
            <ChevronRightIcon className="h-4 w-4 text-white" />
          </button>
        </>
      ) : null}
    </div>
  );
}

export function ShareImageCarousel({
  slides,
  index,
  onShown,
  onDownload,
  themed = false,
  sizes = "(min-width: 768px) 420px, 88vw",
  className,
}: {
  slides: ShareSlide[];
  /** The slide to show (the rally deck's tone chips move it); the fan moves it too. */
  index?: number;
  /** The slide on screen, whenever it or its readiness changes. */
  onShown?: (shown: ShownSlide) => void;
  /** A download of the slide on screen started (the share chokepoint records it). */
  onDownload?: (slide: ShareSlide) => void;
  themed?: boolean;
  sizes?: string;
  className?: string;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [selected, setSelected] = useState(index ?? 0);
  // Slides that have been on screen: only those load (and ask for a missing image).
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set(slides[index ?? 0] ? [slides[index ?? 0].key] : []));
  const [ready, setReady] = useState<ReadonlySet<string>>(() => new Set());
  // Live previews drawn here, by slide and look: what their download saves.
  const [drawnSrc, setDrawnSrc] = useState<Record<string, string>>({});
  const { theme, choose } = useCardTheme();
  const dark = themed && theme === "dark";

  useEffect(() => {
    if (!api) return;
    const onSelect = () => setSelected(api.selectedScrollSnap());
    api.on("select", onSelect);
    return () => {
      api.off("select", onSelect);
    };
  }, [api]);

  useEffect(() => {
    if (api && index !== undefined && index !== api.selectedScrollSnap()) api.scrollTo(index);
  }, [api, index]);

  const current = slides[Math.min(selected, slides.length - 1)];
  if (current && !seen.has(current.key)) setSeen(new Set(seen).add(current.key));

  const urlOf = (slide: ShareSlide): string | null => slide.src ?? (slide.request ? shareImageUrl(themedRequest(slide.request, dark)) : null);
  const readyKey = (slide: ShareSlide) => `${slide.key}|${urlOf(slide)}`;
  const currentReady = !!current && ready.has(readyKey(current));
  const currentToken = !current ? null : current.request ? shareLinkToken(themedRequest(current.request, dark)) : (current.token ?? null);

  // Reported by value (the caller's slides are a fresh array each render).
  const latest = useRef({ onShown, current });
  useEffect(() => {
    latest.current = { onShown, current };
  });
  const currentKey = current?.key ?? null;
  useEffect(() => {
    const { onShown: report, current: slide } = latest.current;
    if (slide && currentKey !== null) report?.({ index: selected, slide, ready: currentReady, token: currentToken });
  }, [currentKey, selected, currentReady, currentToken]);

  const currentUrl = current ? (current.preview ? (drawnSrc[`${current.key}|${dark}`] ?? null) : urlOf(current)) : null;
  const filename = current?.filename && current.request && themedRequest(current.request, dark).theme === "dark" ? current.filename.replace(/\.jpg$/, "-dark.jpg") : current?.filename;
  const download =
    filename && currentUrl && (currentReady || current?.preview)
      ? { href: currentUrl.startsWith("data:") ? currentUrl : shareImageDownloadHref(currentUrl, filename), filename }
      : null;
  const hasDark = themed && slides.some((s) => s.request && shareImageEntry(s.request.image).dark);

  return (
    <div className={cn("w-full", className)} data-share-cards={slides.length}>
      <Carousel setApi={setApi} opts={{ loop: false, align: "center", containScroll: "trimSnaps", startIndex: index ?? 0 }} className="w-full">
        <CarouselContent className="-ml-0">
          {slides.map((slide) => {
            const url = urlOf(slide);
            return (
              <CarouselItem key={slide.key} className="pl-0" data-share-card={slide.key}>
                {seen.has(slide.key) && slide.preview ? (
                  <PreviewSlide
                    key={`${slide.key}|${dark}`}
                    item={slide.preview}
                    dark={dark && !!slide.request && shareImageEntry(slide.request.image).dark}
                    request={slide.request ? themedRequest(slide.request, dark) : undefined}
                    alt={slide.alt}
                    onDrawn={(src) => setDrawnSrc((d) => ({ ...d, [`${slide.key}|${dark}`]: src }))}
                    onLoaded={() => setReady((r) => (r.has(readyKey(slide)) ? r : new Set(r).add(readyKey(slide))))}
                  />
                ) : seen.has(slide.key) ? (
                  <Slide
                    key={url ?? "none"}
                    url={url}
                    request={slide.request ? themedRequest(slide.request, dark) : undefined}
                    alt={slide.alt}
                    sizes={sizes}
                    onLoaded={() => setReady((r) => (r.has(readyKey(slide)) ? r : new Set(r).add(readyKey(slide))))}
                  />
                ) : (
                  <ShareImageSkeleton />
                )}
              </CarouselItem>
            );
          })}
        </CarouselContent>
        <Controls
          download={download}
          onDownload={current && onDownload ? () => onDownload(current) : undefined}
          theme={hasDark ? { dark, toggle: () => choose(dark ? "light" : "dark") } : null}
        />
      </Carousel>
    </div>
  );
}
