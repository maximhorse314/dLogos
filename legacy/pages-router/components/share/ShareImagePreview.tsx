/**
 * ShareImagePreview — Canvas-rendered share image preview.
 *
 * Renders active tone variants for the given template using the Canvas 2D API.
 * Displays a carousel when multiple tones are active; a plain image when only one.
 * A download button floats at the bottom-right corner of every image; the
 * carousel nav controls sit alongside it (carousel only).
 *
 * DEPRECATED legacy copy (unported): never uploads. The App Router copy is
 * app/_shared/share/ShareImagePreview.tsx (a stored card from the registry).
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import Image from "next/image";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon } from "@radix-ui/react-icons";
import { cn } from "@/utils/utils";
import type { ShareToneId } from "@/lib/share-templates/types";
import { renderCandidate } from "@/lib/share-templates/render";
import { buildShareImage } from "@/lib/share-templates/builders";
import { podcastCardFromOpts, speakerCardFromOpts } from "@/lib/share-templates/shared/fromGenerateOpts";
import type { PodcastCardData, SpeakerCardData } from "@/lib/share-templates/shared/types";
import { shareImageEntry, shareImageToken, shareImagesOf, type ShareImageKey } from "@/lib/share-templates/registry";
import { nominationPreviewFacts } from "@/lib/share/previewFacts";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
  useCarouselMultiItem,
} from "@/components/ui/carousel";
import { useNominationCustomShareTemplates } from "@/hooks/useNominationCustomShareTemplates";

// ─── Tone display config (per template) ─────────────────────────────────────
//
// Non-default variants are commented out until designs are ready per template.
// When only one tone is active the carousel is replaced with a plain image.

const GUEST_SHARE_TONES: { id: ShareToneId; label: string }[] = [
  { id: "default", label: "Default" },
  // { id: "casual", label: "Casual" },
  // { id: "thoughtful", label: "Thoughtful" },
  // { id: "rally", label: "Rally" },
  // { id: "hype", label: "Hype" },
];

const PODCAST_SHARE_TONES: { id: ShareToneId; label: string }[] = [
  { id: "default", label: "Default" },
  // { id: "casual", label: "Casual" },
  // { id: "thoughtful", label: "Thoughtful" },
  // { id: "rally", label: "Rally" },
  // { id: "hype", label: "Hype" },
];

const SPEAKER_SHARE_TONES: { id: ShareToneId; label: string }[] = [
  { id: "default", label: "Default" },
  // { id: "casual", label: "Casual" },
  // { id: "thoughtful", label: "Thoughtful" },
  // { id: "rally", label: "Rally" },
  // { id: "hype", label: "Hype" },
];

function getTonesForTemplate(template: "guest_share" | "podcast_share" | "speaker_share") {
  if (template === "podcast_share") return PODCAST_SHARE_TONES;
  if (template === "speaker_share") return SPEAKER_SHARE_TONES;
  return GUEST_SHARE_TONES;
}

// ─── Props ──────────────────────────────────────────────────────────────────

export interface ShareImagePreviewProps {
  /** Required for guest_share and podcast_share; unused for speaker_share */
  podcastSlug?: string;
  /** Required for guest_share and speaker_share; unused for podcast_share */
  xHandle?: string;
  /** Which share template to render. Defaults to "guest_share". */
  template?: "guest_share" | "podcast_share" | "speaker_share";
  /** Data needed for canvas rendering */
  generationData?: {
    guestName: string;
    podcastName: string;
    voteCount: number;
    guestImageUrl?: string;
    podcastImageUrl?: string;
    /**
     * The nomination's admin heading override (guest_share default tone).
     * Drawn into the preview only: this component never uploads (share cards are
     * drawn and stored on the server, lib/share-templates/registry.ts).
     */
    customTitle?: string | null;
  };
  /** Called when the user picks a different tone variant */
  onToneSelect?: (toneId: ShareToneId, paramCode: string) => void;
  /** Currently selected tone (controlled) */
  selectedTone?: ShareToneId;
  /** Nomination podcast id — when set, custom slides are fetched and appended */
  podcastId?: string;
  /**
   * CACHE identity for the custom-slide query, when it differs from `xHandle`.
   * The nomination page keys every `guestPageKeys` entry on the nominee's SLUG
   * but passes the display handle as the identifier; without this the SSR seed
   * and this query are two entries and the component refetches, post-hydration,
   * data the page already shipped. See useNominationCustomShareTemplates.
   */
  slideCacheKey?: string | null;
  /**
   * next/image `sizes` for the slide box. Callers render this preview at very
   * different widths (a 420px column on the nomination page, a full-width modal
   * elsewhere), and there is no default that is correct for all of them — an
   * over-wide value re-downloads bytes the box never shows.
   */
  slideSizes?: string;
  className?: string;
  /**
   * When true, draw a gold shimmer ring around the carousel prev/next arrows
   * (same treatment as the left-sidebar "+" nudge) to invite the user to swipe
   * through templates. Driven by the Rally Toolkit's "Share custom template".
   */
  highlight?: boolean;
  /**
   * Gold-tier sponsors for the sponsor-forward "Presented by" card. When
   * `sponsoredDefault` is true and this is non-empty, that card is shown as the
   * first (default) slide. guest_share only.
   */
  sponsors?: Array<{ name: string; logoUrl?: string | null }>;
  /** Make the sponsored "Presented by" card the default share template. */
  sponsoredDefault?: boolean;
  /** Booster's referral/invite code: keys the share param (`boost-{code}`). */
  boostRefCode?: string;
  /** Booster card content (amount + booster identity). */
  boostData?: {
    amountLabel?: string;
    boosterName?: string;
    boosterHandle?: string;
    boosterAvatarUrl?: string;
  };
  /** Make the boosted card the default share template (for users who boosted). */
  boostedDefault?: boolean;
}

type LegacyTemplate = "guest_share" | "podcast_share" | "speaker_share";

/** The registry entry a legacy template + tone previews. */
function legacyImage(template: LegacyTemplate, tone: ShareToneId): ShareImageKey {
  if (template === "podcast_share") return "podcast.default";
  if (template === "speaker_share") return "speaker.default";
  return shareImagesOf("nomination", { role: "og", scope: "page" }).find((k) => shareImageEntry(k).tone === tone) ?? "nomination.default";
}

interface LegacyCardData {
  guestName: string;
  podcastName: string;
  voteCount: number;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  customTitle?: string;
}

/** Draw a legacy template's preview from its registry entry (the same builder and template the server uses). */
async function drawLegacyCard(canvas: HTMLCanvasElement, template: LegacyTemplate, tone: ShareToneId, d: LegacyCardData): Promise<void> {
  const image = legacyImage(template, tone);
  const item =
    template === "podcast_share"
      ? buildShareImage(image, { card: podcastCardFromOpts({ podcastName: d.podcastName, podcastImageUrl: d.podcastImageUrl }).data as PodcastCardData })
      : template === "speaker_share"
        ? buildShareImage(image, { card: speakerCardFromOpts({ guestName: d.guestName, guestImageUrl: d.guestImageUrl }).data as SpeakerCardData })
        : buildShareImage(
            image,
            nominationPreviewFacts({ guestName: d.guestName, guestImageUrl: d.guestImageUrl, podcastName: d.podcastName, podcastImageUrl: d.podcastImageUrl, votes: d.voteCount, customTitle: d.customTitle }),
          );
  await renderCandidate(canvas, item, "light");
}

// ─── Download helpers ───────────────────────────────────────────────────────

/**
 * Download a share image to the user's device. Data URLs (canvas-rendered tone
 * variants) download directly; remote URLs (custom slides on Supabase storage)
 * are fetched into a blob first so the `download` attribute is honored for the
 * cross-origin case. Falls back to opening the image in a new tab if the fetch
 * is blocked, so the user can always save it manually.
 */
async function downloadShareImage(image: string, filename: string): Promise<void> {
  try {
    let href = image;
    let objectUrl: string | null = null;
    if (!image.startsWith("data:")) {
      const res = await fetch(image, { mode: "cors" });
      if (!res.ok) throw new Error(`fetch failed: ${res.status}`);
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      href = objectUrl;
    }
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (objectUrl) setTimeout(() => URL.revokeObjectURL(objectUrl!), 1000);
  } catch {
    window.open(image, "_blank", "noopener,noreferrer");
  }
}

/**
 * Floating "download image" button. Matches the carousel nav button styling so
 * it reads as part of the same control cluster. Renders nothing until the image
 * is ready. Positioning is supplied by the caller via `className`.
 */
function DownloadButton({
  image,
  filename,
  className,
}: {
  image?: string;
  filename: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  if (!image) return null;
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        try {
          await downloadShareImage(image, filename);
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      aria-label="Download image"
      title="Download image"
      className={cn(
        "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-150",
        "bg-black hover:bg-gray-800 border border-white/20",
        "disabled:opacity-50 disabled:cursor-not-allowed",
        className
      )}
    >
      <DownloadIcon className="h-4 w-4 text-white" />
    </button>
  );
}

// ─── Inner controls (nav buttons must live inside Carousel context) ─────────

function CarouselControls({
  highlight,
  image,
  filename,
}: {
  highlight?: boolean;
  image?: string;
  filename: string;
}) {
  const { scrollPrev, scrollNext, canScrollPrev, canScrollNext } =
    useCarouselMultiItem();

  return (
    <div className="absolute bottom-3 right-3 flex gap-1.5 z-10">
      <DownloadButton image={image} filename={filename} />
      <button
        onClick={scrollPrev}
        disabled={!canScrollPrev}
        aria-label="Previous template"
        className={cn(
          "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-150",
          "bg-black hover:bg-gray-800 border border-white/20",
          "disabled:opacity-25 disabled:cursor-not-allowed",
          highlight && "nudge-ring"
        )}
      >
        <ChevronLeftIcon className="h-4 w-4 text-white" />
      </button>
      <button
        onClick={scrollNext}
        disabled={!canScrollNext}
        aria-label="Next template"
        className={cn(
          "h-8 w-8 rounded-xl flex items-center justify-center transition-all duration-150",
          "bg-black hover:bg-gray-800 border border-white/20",
          "disabled:opacity-25 disabled:cursor-not-allowed",
          highlight && "nudge-ring"
        )}
      >
        <ChevronRightIcon className="h-4 w-4 text-white" />
      </button>
    </div>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────

/**
 * One carousel slide's picture.
 *
 * TWO KINDS OF SOURCE, AND ONLY ONE OF THEM IS A DOWNLOAD. Tone/sponsored/
 * boosted slides are `data:` URLs this component just drew into a canvas —
 * already at the exact output size, already in memory, and nothing next/image
 * can improve (it refuses data URLs anyway). Custom slides are admin uploads
 * living at full resolution in Supabase Storage, and `getProxiedImageUrl`
 * passes `supabase.co` through untouched, so a raw <img> here shipped the
 * ORIGINAL 1200x630 JPEG — measured at 1.3-1.8 MB apiece, 4.97 MB for the four
 * on one nomination, to paint a box ~400px wide, well below the fold.
 *
 * So: remote sources go through next/image (resized, AVIF, lazy); data URLs
 * stay a plain <img>.
 */
function SlideImage({
  src,
  alt,
  sizes,
  draggable,
}: {
  src: string;
  alt: string;
  sizes: string;
  draggable?: boolean;
}) {
  if (src.startsWith("data:") || src.startsWith("blob:")) {
    return (
      <img
        src={src}
        alt={alt}
        className="absolute inset-0 w-full h-full object-cover"
        draggable={draggable}
      />
    );
  }
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      loading="lazy"
      className="object-cover"
      draggable={draggable}
    />
  );
}

export function ShareImagePreview(props: ShareImagePreviewProps) {
  const {
    podcastSlug,
    xHandle,
    template = "guest_share",
    generationData,
    onToneSelect,
    selectedTone: controlledTone,
    className,
    highlight,
    sponsors = [],
    sponsoredDefault = false,
    boostRefCode,
    boostData,
    boostedDefault = false,
  } = props;
  const activeTones = getTonesForTemplate(template);
  // The sponsored "Presented by" card is a guest-only treatment.
  const showSponsored = sponsoredDefault && template === "guest_share" && sponsors.length > 0;
  // The boosted card is guest-only and needs the booster's referral code (key).
  const showBoosted = boostedDefault && template === "guest_share" && !!boostRefCode;

  const [internalTone, setInternalTone] = useState<ShareToneId>("default");
  const selectedTone = controlledTone ?? internalTone;

  // Canvas-rendered data URLs per tone
  const [renderedImages, setRenderedImages] = useState<Record<string, string>>(
    {}
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Carousel API for programmatic scroll
  const [api, setApi] = useState<CarouselApi>();

  // Index of the currently centered slide — drives which image the download
  // button saves in carousel mode.
  const [currentIndex, setCurrentIndex] = useState(0);

  // Stable filename prefix from whatever identity we have for this template.
  const downloadIdPart = (xHandle ?? podcastSlug ?? "share")
    .replace(/^@/, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .toLowerCase();
  const buildDownloadFilename = (label: string) =>
    `dlogos-${downloadIdPart}-${label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")}.jpg`;

  // Custom slides fetched from the per-nomination share-templates endpoint.
  // Only applies to guest_share (template undefined defaults to guest_share).
  const { templates: customSlides } = useNominationCustomShareTemplates({
    podcastId: props.podcastId,
    identifier:
      props.template === "guest_share" || !props.template ? props.xHandle : undefined,
    cacheKey: props.slideCacheKey,
  });
  // Deliberately conservative: a caller that gives no `sizes` gets a value that
  // covers the widest box this component is mounted in, so the fallback is a
  // few wasted bytes rather than a blurry card.
  const slideSizes = props.slideSizes ?? "(min-width: 640px) 600px, 92vw";

  // The sponsored and boosted cards were drawn and uploaded here by the browser. Share images are
  // drawn on the server now (lib/share-templates/registry.ts); this dead component no longer draws them.
  const sponsoredDataUrl: string | undefined = undefined;
  const boostedDataUrl: string | undefined = undefined;

  // Unified slide list: boosted card, then sponsored card, then tone variants, then customs.
  type SlidesEntry =
    | { kind: "boosted"; dataUrl: string | undefined; label: string }
    | { kind: "sponsored"; dataUrl: string | undefined; label: string }
    | { kind: "tone"; tone: { id: ShareToneId; label: string }; dataUrl: string | undefined }
    | { kind: "custom"; slot: number; imageUrl: string; label: string };

  const allSlides: SlidesEntry[] = [
    ...(showBoosted
      ? [{ kind: "boosted" as const, dataUrl: boostedDataUrl, label: "Boosted" }]
      : []),
    ...(showSponsored
      ? [{ kind: "sponsored" as const, dataUrl: sponsoredDataUrl, label: "Presented by" }]
      : []),
    ...activeTones.map((tone) => ({
      kind: "tone" as const,
      tone,
      dataUrl: renderedImages[tone.id],
    })),
    ...customSlides.map((c) => ({
      kind: "custom" as const,
      slot: c.slot,
      imageUrl: c.image_url,
      label: `Custom ${c.slot}`,
    })),
  ];

  // Sync carousel slide → selectedTone / custom param code
  useEffect(() => {
    if (!api) return;
    const handler = () => {
      const i = api.selectedScrollSnap();
      setCurrentIndex(i);
      const slide = allSlides[i];
      if (!slide) return;
      if (slide.kind === "tone") {
        setInternalTone(slide.tone.id);
        const code = shareImageToken({ image: legacyImage(template, slide.tone.id) }) ?? "gd";
        onToneSelect?.(slide.tone.id, code);
      } else if (slide.kind === "boosted") {
        // Booster's card — share param keyed by their referral code (boost-{ref}).
        setInternalTone("default");
        onToneSelect?.("default" as ShareToneId, boostRefCode ? `boost-${boostRefCode}` : "gd");
      } else if (slide.kind === "sponsored") {
        // No stored OG variant for the sponsored card — share the default gd link.
        setInternalTone("default");
        onToneSelect?.("default" as ShareToneId, "gd");
      } else {
        // Pass a synthetic ShareToneId — parent treats custom as "default" tone
        // for tone-based logic; the code carries the real selection.
        onToneSelect?.("default" as ShareToneId, `c${slide.slot}`);
      }
    };
    handler(); // fire once for the initial slide
    api.on("select", handler);
    return () => { api.off("select", handler); };
  }, [api, allSlides.length, template, onToneSelect]);

  // Render active tones via canvas when generationData becomes available
  useEffect(() => {
    if (!generationData) return;

    const data: LegacyCardData = {
      guestName: generationData.guestName,
      podcastName: generationData.podcastName,
      voteCount: generationData.voteCount,
      guestImageUrl: generationData.guestImageUrl,
      podcastImageUrl: generationData.podcastImageUrl,
      customTitle: generationData.customTitle ?? undefined,
    };

    const canvas = document.createElement("canvas");
    canvasRef.current = canvas;
    let cancelled = false;

    async function renderAll() {
      // Render selected tone first for instant display
      const orderedTones = [
        selectedTone,
        ...activeTones.map((t) => t.id).filter((id) => id !== selectedTone),
      ];

      for (const toneId of orderedTones) {
        if (cancelled) return;
        try {
          await drawLegacyCard(canvas, template ?? "guest_share", toneId, data);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
          if (!cancelled) {
            setRenderedImages((prev) => ({ ...prev, [toneId]: dataUrl }));
          }
        } catch (err) {
          console.warn(`[ShareImagePreview] Failed to render ${toneId}:`, err);
        }
      }
    }

    renderAll();

    return () => {
      cancelled = true;
      canvasRef.current = null;
    };
  }, [
    generationData?.guestName,
    generationData?.podcastName,
    generationData?.voteCount,
    generationData?.guestImageUrl,
    generationData?.podcastImageUrl,
    generationData?.customTitle,
    podcastSlug,
    xHandle,
    template,
  ]);

  // Single image — no carousel (only one slide total)
  if (allSlides.length === 1) {
    const only = allSlides[0];
    const dataUrl = only.kind === "custom" ? only.imageUrl : only.dataUrl;
    const label = only.kind === "tone" ? only.tone.label : only.label;
    return (
      <div className={cn("w-full", className)}>
        <div
          className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-900"
          style={{ aspectRatio: "1200 / 630" }}
        >
          {dataUrl ? (
            <>
              <SlideImage
                src={dataUrl}
                alt={`${label} share template`}
                sizes={slideSizes}
              />
              <DownloadButton
                image={dataUrl}
                filename={buildDownloadFilename(label)}
                className="absolute bottom-3 right-3 z-10"
              />
            </>
          ) : (
            <div className="absolute inset-0 bg-gray-900 flex items-center justify-center">
              <div className="w-6 h-6 border-2 border-white/20 border-t-white/60 rounded-full animate-spin" />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Image + label of the centered slide, for the download button.
  const currentSlide = allSlides[currentIndex];
  const currentImage = currentSlide
    ? currentSlide.kind === "custom"
      ? currentSlide.imageUrl
      : currentSlide.dataUrl
    : undefined;
  const currentLabel = currentSlide
    ? currentSlide.kind === "tone"
      ? currentSlide.tone.label
      : currentSlide.label
    : "share";

  return (
    <div className={cn("w-full", className)}>
      <Carousel
        setApi={setApi}
        opts={{ loop: false, align: "center", containScroll: "trimSnaps" }}
        className="w-full"
      >
        {/* Image slides (tones + customs) */}
        <CarouselContent className="-ml-0">
          {allSlides.map((slide) => {
            const key =
              slide.kind === "tone"
                ? `t-${slide.tone.id}`
                : slide.kind === "custom"
                  ? `c-${slide.slot}`
                  : slide.kind; // "sponsored" | "boosted"
            const label = slide.kind === "tone" ? slide.tone.label : slide.label;
            const dataUrl = slide.kind === "custom" ? slide.imageUrl : slide.dataUrl;
            return (
              <CarouselItem
                key={key}
                // Mobile peek: ~84% width per slide so neighbours show ~8% each.
                // sm: keeps the original full-width layout.
                className="pl-0 basis-[84%] sm:basis-full"
              >
                <div
                  className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-900 mx-auto"
                  style={{ aspectRatio: "1200 / 630" }}
                >
                  {dataUrl ? (
                    <SlideImage
                      src={dataUrl}
                      alt={`${label} share template`}
                      sizes={slideSizes}
                      draggable={false}
                    />
                  ) : (
                    <div className="absolute inset-0 bg-gray-900 flex items-center justify-center">
                      <div className="w-6 h-6 border-2 border-white/20 border-t-white/60 rounded-full animate-spin" />
                    </div>
                  )}
                </div>
              </CarouselItem>
            );
          })}
        </CarouselContent>

        {/* Download + nav buttons — bottom right, inside the carousel container */}
        <CarouselControls
          highlight={highlight}
          image={currentImage}
          filename={buildDownloadFilename(currentLabel)}
        />
      </Carousel>
    </div>
  );
}

export default ShareImagePreview;
