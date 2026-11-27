import React, { useState } from "react";
import Image from "next/image";
import {
  isGenericFallbackUrl,
  isKnownFallbackDimensions,
  isValidImageUrl,
  resolveHexagonAvatarSrc,
} from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/utils/utils";

export interface HexagonFan {
  /** Stable key. Falls back to the index when absent. */
  id?: string | number;
  /** Display name. Ignored for private fans, who are counted but never named. */
  name: string;
  /** Raw avatar value — full URL, bare Supabase filename, or nothing. */
  imageUrl?: string | null;
  /** Overrides the initials derived from `name` when the caller has better ones. */
  initials?: string;
  /** Pledge/boost amount in cents. Omit for a vote (name-only tooltip). */
  amountCents?: number | null;
  /** Backed privately: striped placeholder hex, "A private backer" tooltip. */
  isPrivate?: boolean;
}

export interface HexagonFanStackProps {
  /** Fans in paint order — first is leftmost, each next one overlaps it. */
  fans: HexagonFan[];
  /** Hex width in px. Height follows at 1.14x, the prototype's 50x57. */
  size?: number;
  /** Hexes to render before collapsing the rest into a +N chip. */
  max?: number;
  /**
   * The separation stroke. Defaults to `var(--fan-stack-gap)` — delphi paper
   * light, delphi dark paper in `.dark`. IT MUST MATCH THE SURFACE THE STACK
   * SITS ON: on a white card pass white, or the cut-out illusion dies and the
   * hexes read as outlined in a stray cream. This prop is a single colour, so
   * for a surface that differs per theme set the variable from `className`
   * instead: `"dark:[--fan-stack-gap:#16131d]"`.
   */
  gapColor?: string;
  /**
   * Total fans when the caller holds more than it passed in `fans` (e.g. a
   * leaderboard row that has a vote count but only fetched five avatars).
   * Drives the +N chip; defaults to `fans.length`.
   */
  totalCount?: number;
  /**
   * Hexes are tab stops with an `img` role by default. Pass `false` when the
   * stack already sits inside a link or button — nesting focus targets inside
   * an interactive ancestor is what breaks keyboard order. Hover tooltips
   * still work.
   */
  interactive?: boolean;
  className?: string;
  /** Describes the stack to screen readers. */
  ariaLabel?: string;
}

const HEX_CLIP = "polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)";
const HEIGHT_RATIO = 57 / 50;
const OVERLAP_RATIO = 14 / 50;
const MAT_RATIO = 3 / 50;
const RING_RATIO = 6 / 50;

const RING_GRADIENT =
  "linear-gradient(165deg, #5eead4 0%, #14b8a6 48%, #0d9488 100%)";
const CORE_GRADIENT = "linear-gradient(150deg, #0f766e, #12403b)";
const PRIVATE_CORE_GRADIENT =
  "repeating-linear-gradient(135deg, rgba(13,148,136,.3) 0 3px, rgba(13,148,136,0) 3px 7px), linear-gradient(150deg, #eefaf7, #cdeee8)";
/** Gold on the ink bubble — the amount is the one thing that gets colour. */
const TOOLTIP_GOLD = "#e3bd6a";

export const getFanInitials = (name: string): string => {
  // `part[0]` and `.slice(0, 2)` index by UTF-16 code UNIT, not code point.
  // Plenty of real names in this app end (or start) with an emoji — flags in
  // particular are TWO surrogate pairs — so a bare index lands on one half of
  // a surrogate pair. That lone surrogate renders fine on its own (nothing
  // throws), but React's server string-escaper and the browser's DOM text
  // renderer disagree on what to do with it, producing a permanent hydration
  // mismatch ("" server / "�" client) on every load. `Array.from` groups
  // surrogate pairs back into one element, so indexing by code point is safe.
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();
  return Array.from(initials).slice(0, 2).join("") || "?";
};

export const formatFanAmount = (amountCents: number): string => {
  const dollars = amountCents / 100;
  const whole = amountCents % 100 === 0;
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
};

interface FanHexProps {
  fan: HexagonFan;
  size: number;
  isFirst: boolean;
  interactive: boolean;
}

const FanHex: React.FC<FanHexProps> = ({ fan, size, isFirst, interactive }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imageError = !!fan.imageUrl && failedSrc === fan.imageUrl;

  const isPrivate = Boolean(fan.isPrivate);
  const displayName = isPrivate ? "A private backer" : fan.name;
  const amount =
    typeof fan.amountCents === "number" && Number.isFinite(fan.amountCents)
      ? formatFanAmount(fan.amountCents)
      : null;
  const label = amount ? `${displayName}, ${amount}` : displayName;

  const resolvedSrc = isPrivate ? null : resolveHexagonAvatarSrc(fan.imageUrl);
  const showImage =
    isValidImageUrl(resolvedSrc) && !isGenericFallbackUrl(resolvedSrc) && !imageError;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          data-testid="fan-hex"
          data-private={isPrivate ? "true" : undefined}
          tabIndex={interactive ? 0 : undefined}
          role={interactive ? "img" : undefined}
          aria-label={interactive ? label : undefined}
          className={cn(
            "relative shrink-0 rounded-[14px] outline-none transition-transform duration-300 ease-out",
            "hover:z-10 focus-visible:z-10",
            "hover:-translate-y-[8%] focus-visible:-translate-y-[8%]",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0d9488]"
          )}
          style={{
            width: size,
            height: Math.round(size * HEIGHT_RATIO),
            marginLeft: isFirst ? 0 : -Math.round(size * OVERLAP_RATIO),
          }}
        >
          {/* The mat IS the white space: a full-size hex in the surface colour
              that the previous hex's edge disappears into. */}
          <span
            data-testid="fan-hex-mat"
            aria-hidden="true"
            className="absolute inset-0"
            style={{ clipPath: HEX_CLIP, background: "var(--fan-stack-gap, #fbf6f0)" }}
          />
          <span
            aria-hidden="true"
            className="absolute"
            style={{
              inset: Math.max(2, Math.round(size * MAT_RATIO)),
              clipPath: HEX_CLIP,
              background: RING_GRADIENT,
            }}
          />
          <span
            aria-hidden="true"
            className="absolute flex items-center justify-center overflow-hidden"
            style={{
              inset: Math.max(4, Math.round(size * RING_RATIO)),
              clipPath: HEX_CLIP,
              background: isPrivate ? PRIVATE_CORE_GRADIENT : CORE_GRADIENT,
            }}
          >
            <span
              className="font-bold tracking-[0.04em]"
              style={{
                fontSize: Math.max(8, Math.round(size * (isPrivate ? 14 : 12) / 50)),
                color: isPrivate ? "#0d9488" : "#d7fdf4",
              }}
            >
              {isPrivate ? "·" : fan.initials || getFanInitials(fan.name)}
            </span>
            {showImage && resolvedSrc ? (
              /*
               * next/image, NOT a raw <img>, and the gap was 3.79 MB on one avatar.
               * These hexes paint at 24-50px; the source is whatever a fan uploaded,
               * and one row was a 2418x2880 JPEG the browser pulled in full to draw
               * at 34x40. `sizes` is the rendered width, so the optimizer returns the
               * smallest bucket that covers it.
               *
               * next/image is the only thing in this codebase that changes the
               * pixels on the wire.
               */
              <Image
                src={resolvedSrc}
                alt=""
                fill
                sizes={`${size}px`}
                loading="lazy"
                className="object-cover"
                onError={() => setFailedSrc(fan.imageUrl ?? null)}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (isKnownFallbackDimensions(img.naturalWidth, img.naturalHeight)) {
                    setFailedSrc(fan.imageUrl ?? null);
                  }
                }}
              />
            ) : null}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        sideOffset={8}
        className="max-w-none whitespace-nowrap rounded-full border-0 bg-[#251633] px-3 py-1.5 text-[11.5px] font-semibold text-[#fbf6f0]"
      >
        {displayName}
        {amount ? (
          <>
            {", "}
            <span className="font-bold" style={{ color: TOOLTIP_GOLD }}>
              {amount}
            </span>
          </>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
};

/**
 * HexagonFanStack — THE default treatment for stacked fans app-wide.
 *
 * Per the founder, every overlapping fan/voter/backer stack in the product
 * renders through this molecule: teal hexagons overlapping left-to-right,
 * each wearing a thick stroke in the SURFACE colour so overlapped neighbours
 * separate with clean air, plus an ink tooltip pill naming the fan and — when
 * there is one — their amount in gold. Lifted verbatim from the pledge-card
 * prototype (`prototypes/pledge-card-epic.html`, PROPOSED section).
 *
 * DO NOT hand-roll another avatar stack. If a surface needs something this
 * does not do, add the prop here so every stack moves together; a one-off
 * `-space-x-2` row of avatars will drift off the house look within a sprint.
 *
 * Composes rather than nests `HexagonVoterAvatar`: that atom paints its hex
 * mask and its gradient stroke over the same inset-0 box, so there is no
 * layer left to carry the paper mat that makes the gap. It shares the atom's
 * gradient stops and reuses its exported image-resolution chain, so an avatar
 * resolves identically in both.
 */
export const HexagonFanStack: React.FC<HexagonFanStackProps> = ({
  fans,
  size = 40,
  max,
  gapColor,
  totalCount,
  interactive = true,
  className,
  ariaLabel = "Fans",
}) => {
  if (!fans || fans.length === 0) return null;

  const visible = typeof max === "number" && max > 0 ? fans.slice(0, max) : fans;
  const total = typeof totalCount === "number" ? totalCount : fans.length;
  const overflow = Math.max(0, total - visible.length);

  return (
    <TooltipProvider delayDuration={100}>
      <div
        data-testid="hexagon-fan-stack"
        aria-label={ariaLabel}
        className={cn("flex items-center", className)}
        style={gapColor ? ({ "--fan-stack-gap": gapColor } as React.CSSProperties) : undefined}
      >
        {visible.map((fan, index) => (
          <FanHex
            key={fan.id ?? `${fan.name}-${index}`}
            fan={fan}
            size={size}
            isFirst={index === 0}
            interactive={interactive}
          />
        ))}
        {overflow > 0 ? (
          <div
            data-testid="fan-hex-overflow"
            role={interactive ? "img" : undefined}
            aria-label={interactive ? `+${overflow} more` : undefined}
            className="relative shrink-0"
            style={{
              width: size,
              height: Math.round(size * HEIGHT_RATIO),
              marginLeft: visible.length ? -Math.round(size * OVERLAP_RATIO) : 0,
            }}
          >
            <span
              aria-hidden="true"
              className="absolute inset-0"
              style={{ clipPath: HEX_CLIP, background: "var(--fan-stack-gap, #fbf6f0)" }}
            />
            <span
              aria-hidden="true"
              className="absolute"
              style={{
                inset: Math.max(2, Math.round(size * MAT_RATIO)),
                clipPath: HEX_CLIP,
                background: RING_GRADIENT,
              }}
            />
            <span
              aria-hidden="true"
              className="absolute flex items-center justify-center"
              style={{
                inset: Math.max(4, Math.round(size * RING_RATIO)),
                clipPath: HEX_CLIP,
                background: CORE_GRADIENT,
              }}
            >
              <span
                className="font-bold tracking-[0.04em] text-[#d7fdf4]"
                style={{ fontSize: Math.max(8, Math.round(size * 12 / 50)) }}
              >
                +{overflow}
              </span>
            </span>
          </div>
        ) : null}
      </div>
    </TooltipProvider>
  );
};

export default HexagonFanStack;
