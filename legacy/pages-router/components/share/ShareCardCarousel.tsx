/**
 * The share section's card carousel: one canvas per OFFERED candidate family.
 *
 * Client-only and loaded on its own chunk (the page imports it through
 * `next/dynamic`), because the drawing code behind `renderCandidate` is the
 * whole candidates register and has no business in a podcast or speaker page's
 * first load.
 *
 * ALWAYS THE LIGHT THEME. These are previews of the cards the app actually
 * bakes and unfurls, and the production default cards are the register's light
 * theme (`lib/canvas-share/generate.ts`). Drawing the dark variant next to a
 * dark page would look tidier and would be a picture of a card nobody receives.
 */

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from "@radix-ui/react-icons";
import { cn } from "@/utils/utils";
import { renderCandidate } from "@/lib/share-templates/render";
import type { ShareSectionCard } from "@/components/share/pageShareLogic";
import type { CandidateKind } from "@/lib/share-templates/shared/types";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  useCarouselMultiItem,
} from "@/components/ui/carousel";

interface ShareCardCarouselProps {
  slides: ShareSectionCard[];
  /** Names the page in each canvas's accessible label. */
  subjectName: string;
  /** File name per card. Given, every drawn card carries a download button. */
  downloadName?: (kind: CandidateKind) => string;
  /** Called once a card's file has been handed to the browser. */
  onDownloaded?: (kind: CandidateKind) => void;
}

type CardDownload = Pick<ShareCardCarouselProps, "downloadName" | "onDownloaded">;

const BUTTON =
  "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-150 bg-black hover:bg-gray-800 border border-white/20 disabled:opacity-25 disabled:cursor-not-allowed";

/**
 * Saves the card exactly as drawn: the visible canvas holds the full 1200x630
 * render, so the file is the same image the page shows, not a screenshot of it.
 */
function DownloadCardButton({
  canvas,
  kind,
  downloadName,
  onDownloaded,
}: CardDownload & { canvas: React.RefObject<HTMLCanvasElement | null>; kind: CandidateKind }) {
  const [busy, setBusy] = useState(false);
  if (!downloadName) return null;

  const save = () => {
    const el = canvas.current;
    if (!el || busy) return;
    setBusy(true);
    try {
      el.toBlob((blob) => {
        setBusy(false);
        if (!blob) return;
        const href = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = href;
        a.download = downloadName(kind);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
        onDownloaded?.(kind);
      }, "image/png");
    } catch {
      // A canvas tainted by a cross-origin image cannot be exported. The card
      // still shows; the button just does nothing rather than half-working.
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={save}
      disabled={busy}
      aria-label="Download image"
      title="Download image"
      className={cn(BUTTON, "absolute top-3 right-3 z-10")}
    >
      <DownloadIcon className="h-4 w-4 text-white" />
    </button>
  );
}

type DrawState = "drawing" | "drawn" | "failed";

function CardCanvas({
  slide,
  subjectName,
  downloadName,
  onDownloaded,
}: { slide: ShareSectionCard; subjectName: string } & CardDownload) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const seq = useRef(0);
  const [state, setState] = useState<DrawState>("drawing");

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const mine = ++seq.current;
    // Draw offscreen first so a slow image never leaves the visible canvas
    // half-painted, then copy across — the same shape the hub's frame uses.
    const off = document.createElement("canvas");
    renderCandidate(off, slide.item, "light", slide.renderOptions)
      .then(() => {
        if (mine !== seq.current) return;
        canvas.width = off.width;
        canvas.height = off.height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
        setState("drawn");
      })
      .catch(() => {
        // A card that cannot be drawn leaves an empty frame, NOT a spinner that
        // never stops: the section has given up, and saying "loading" forever
        // would be the softest kind of lie. The buttons beside it are
        // unaffected, and the crawler fetches the baked card regardless.
        if (mine === seq.current) setState("failed");
      });
  }, [slide.item, slide.renderOptions]);

  return (
    <div
      className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-900 mx-auto"
      style={{ aspectRatio: "1200 / 630" }}
      data-share-card={slide.kind}
      data-draw-state={state}
    >
      <canvas
        ref={ref}
        width={1200}
        height={630}
        className="absolute inset-0 w-full h-full"
        aria-label={`Share card for ${subjectName}`}
      />
      {state === "drawn" && (
        <DownloadCardButton canvas={ref} kind={slide.kind} downloadName={downloadName} onDownloaded={onDownloaded} />
      )}
      {state === "drawing" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-gray-400/30 border-t-gray-400/70 rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}

function CarouselArrows() {
  const { scrollPrev, scrollNext, canScrollPrev, canScrollNext } = useCarouselMultiItem();
  const base = BUTTON;
  return (
    <div className="absolute bottom-3 right-3 flex gap-1.5 z-10">
      <button type="button" onClick={scrollPrev} disabled={!canScrollPrev} aria-label="Previous card" className={cn(base)}>
        <ChevronLeftIcon className="h-4 w-4 text-white" />
      </button>
      <button type="button" onClick={scrollNext} disabled={!canScrollNext} aria-label="Next card" className={cn(base)}>
        <ChevronRightIcon className="h-4 w-4 text-white" />
      </button>
    </div>
  );
}

export function ShareCardCarousel({ slides, subjectName, downloadName, onDownloaded }: ShareCardCarouselProps) {
  // No offered family means no carousel — never an empty frame standing in for
  // one. The section above decides whether anything renders at all.
  if (slides.length === 0) return null;

  if (slides.length === 1) {
    return (
      <div className="w-full" data-share-cards="1">
        <CardCanvas slide={slides[0]} subjectName={subjectName} downloadName={downloadName} onDownloaded={onDownloaded} />
      </div>
    );
  }

  return (
    <div className="w-full" data-share-cards={slides.length}>
      <Carousel opts={{ loop: false, align: "center", containScroll: "trimSnaps" }} className="w-full">
        <CarouselContent className="-ml-0">
          {slides.map((slide) => (
            // Mobile peek: neighbours show ~8% each, matching the guest page's
            // share carousel.
            <CarouselItem key={slide.id} className="pl-0 basis-[84%] sm:basis-full">
              <CardCanvas slide={slide} subjectName={subjectName} downloadName={downloadName} onDownloaded={onDownloaded} />
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselArrows />
      </Carousel>
    </div>
  );
}

export default ShareCardCarousel;
