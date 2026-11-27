import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { cn, getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import { wellFormed } from "@/app/_shared/lib/text";
import styles from "./avatars.module.css";
import { ChevronSymbol } from "@/app/_shared/primitives/BlinkerArrow";
import { imageUrlOr, renderableImage, unwrapProxiedImage } from "@/lib/images/renderable";
import { initialsOf } from "@/app/_shared/lib/browseLogic";

export { wellFormed };

/**
 * Server-rendered copies of the page's avatar atoms, styled byte-for-byte like
 * the originals (`components/v3/V3Primitives.tsx`, `components/ui/atoms/avatars/
 * HexagonVoterAvatar.tsx`, `components/nomination/NomineeAvatar.tsx`).
 *
 * The originals swap to initials in an `onError` handler. Here the initials are
 * always rendered underneath and the photo sits on top as an `AvatarPhoto`; a
 * photo that fails is hidden by the site's one fallback path (`ImageFallbacks`),
 * because a failed image otherwise paints the browser's broken-image icon over
 * the initials (Chrome and Safari both do, even for `alt=""`).
 */

const GENERIC_FALLBACK_PATHS = ["/images/podcast_banner.png", "/images/fallback.png"];
const isGenericFallbackUrl = (url?: string | null) =>
  !!url && GENERIC_FALLBACK_PATHS.some((p) => url.endsWith(p));
const isBareFilename = (s: string) => !/^([a-z][a-z0-9+.-]*:|\/)/i.test(s);
const isValidImageUrl = (url?: string | null) =>
  !!url && (url.startsWith("/") || url.startsWith("http") || url.startsWith("data:"));

/** The shared normaliser every avatar on the page goes through: an old proxied
 *  URL → its source, generic placeholders → none, bare storage filenames →
 *  bucket URL, Twitter `_normal` → hi-res, then `imageUrlOr` (no banner fallback). */
export function resolveAvatarSrc(src?: string | null): string | null {
  let s = typeof src === "string" ? unwrapProxiedImage(src) : null;
  if (!s || isGenericFallbackUrl(s)) return null;
  if (isBareFilename(s)) s = getAvatarImageUrl(s);
  if (!s) return null;
  const renderable = imageUrlOr(getHighResTwitterAvatar(s), "");
  return isValidImageUrl(renderable) && !isGenericFallbackUrl(renderable) ? renderable : null;
}

/** "John Doe" → "JD"; "Lex" → "L"; blank → "?". Same as V3Primitives. */
export function twoInitials(name?: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].charAt(0).toUpperCase();
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase();
}

// ─── GoldRingAvatar ─────────────────────────────────────────────────────────

const GOLD_SIZES = {
  sm: { outer: "w-8 h-8", text: "text-xs", px: 32 },
  md: { outer: "w-10 h-10", text: "text-sm", px: 40 },
  lg: { outer: "w-12 h-12", text: "text-base", px: 48 },
  xl: { outer: "w-16 h-16", text: "text-lg", px: 64 },
} as const;

export function GoldRingAvatar({
  name,
  imageUrl,
  size = "md",
  className = "",
}: {
  name: string;
  imageUrl?: string | null;
  size?: keyof typeof GOLD_SIZES;
  className?: string;
}) {
  const s = GOLD_SIZES[size];
  const src = resolveAvatarSrc(imageUrl);
  return (
    <div className={`${s.outer} rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] flex-shrink-0 ${className}`}>
      <div className="relative w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        <div className="person-initials w-full h-full rounded-full flex items-center justify-center">
          <span className={`${s.text} font-bold`}>{wellFormed(twoInitials(name))}</span>
        </div>
        {src && (
          <AvatarPhoto
            src={src}
            alt=""
            width={s.px}
            height={s.px}
            loading="lazy"
            className="absolute inset-[2px] w-[calc(100%-4px)] h-[calc(100%-4px)] rounded-full object-cover"
          />
        )}
      </div>
    </div>
  );
}

// ─── PodcastGradientBorder ──────────────────────────────────────────────────

export function PodcastGradientBorder({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10 ${className}`}
      style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
    >
      <div className="rounded-[10px] p-[3px] bg-white dark:bg-[#0e0b16]">{children}</div>
    </div>
  );
}

// ─── ShowArtwork ────────────────────────────────────────────────────────────

/** The tile's dark palette, for a surface that is dark in both themes (a banner, a closing band). */
export const SHOW_TILE_ON_DARK = "from-[#2a2150] to-[#1a1333] text-[#b4a6ff]";

/** Below this `width` a mark is a badge: one initial, sized to read. */
const BADGE_MAX_PX = 24;

/**
 * The one podcast mark (decided 2026-10-15): the show's artwork over its designed placeholder, the
 * show's initials (`initialsOf`, the person marks' rule) on an opaque violet tile, in the same box.
 * A show with no artwork, a stored placeholder (`renderableImage`) and an artwork that fails
 * (`ImageFallbacks` hides it) all show the tile. Initials scale with the box (container units).
 *
 * With `frameClassName` it draws the standard purple border (`PodcastGradientBorder`) itself, and
 * `frameClassName` sizes the whole mark (`h-14 w-14`); without, it fills a frame drawn by its
 * caller (a hero's glow, a section's plate, a badge). `alt` names the mark; leave it "" when the
 * show's name is written beside it.
 *
 * A badge under 24 px (`width`) shows one initial, larger, so it still reads. On a surface that is
 * dark in both themes, pass `initialsClassName={SHOW_TILE_ON_DARK}`.
 */
export function ShowArtwork({
  src,
  name,
  width,
  height = width,
  sizes,
  priority = false,
  alt = "",
  className,
  initialsClassName,
  frameClassName,
  unoptimized = false,
}: {
  src?: string | null;
  name: string | null | undefined;
  width: number;
  height?: number;
  sizes?: string;
  /** Above the fold: fetched eagerly at high priority. */
  priority?: boolean;
  alt?: string;
  /** The face's rounding when its frame is not the standard one. */
  className?: string;
  /** Overrides the initials' size or tone. */
  initialsClassName?: string;
  /** Draw the standard border; sizes the whole mark. */
  frameClassName?: string;
  /** `src` is already the final URL (a `/_next/image` one the caller preloaded): drawn as it is. */
  unoptimized?: boolean;
}) {
  const art = renderableImage(src, "show");
  const badge = width < BADGE_MAX_PX;
  const initials = initialsOf(name ?? "");
  const face = (
    <span
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={cn("relative block aspect-square h-full w-full overflow-hidden rounded-[7px] [container-type:inline-size]", className)}
    >
      <span
        className={cn(
          "absolute inset-0 flex select-none items-center justify-center bg-gradient-to-br from-[#ede9fe] to-[#ddd6fe] font-bold tracking-tight text-dld-violetMid dark:from-[#2a2150] dark:to-[#1a1333] dark:text-[#b4a6ff]",
          badge ? "text-[length:60cqi]" : "text-[length:34cqi]",
          initialsClassName,
        )}
      >
        {wellFormed(badge ? Array.from(initials)[0] : initials)}
      </span>
      {art && (
        <AvatarPhoto
          src={art}
          alt=""
          width={width}
          height={height}
          sizes={sizes}
          unoptimized={unoptimized}
          draggable={false}
          {...(priority ? { fetchPriority: "high" as const, loading: "eager" as const } : { loading: "lazy" as const })}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </span>
  );
  return frameClassName ? <PodcastGradientBorder className={frameClassName}>{face}</PodcastGradientBorder> : face;
}

// ─── NomineeAvatar ──────────────────────────────────────────────────────────

/** Fills its (round) parent. Initials rule differs from the ring avatars on
 *  purpose — it's the original's: one word → first two letters. */
function nomineeInitials(name?: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function NomineeAvatar({
  src,
  name,
  initialsClassName,
  priority = false,
  sizes,
}: {
  src?: string | null;
  name: string;
  initialsClassName?: string;
  priority?: boolean;
  sizes: string;
}) {
  const resolved = resolveAvatarSrc(src);
  return (
    <div className="relative w-full h-full">
      <div
        className={cn(
          "person-initials w-full h-full rounded-full flex items-center justify-center font-bold",
          initialsClassName,
        )}
      >
        {wellFormed(nomineeInitials(name))}
      </div>
      {resolved && (
        <AvatarPhoto
          src={resolved}
          alt=""
          fill
          sizes={sizes}
          priority={priority}
          loading={priority ? undefined : "lazy"}
          className="object-cover rounded-full"
        />
      )}
    </div>
  );
}

// ─── HexagonVoterAvatar ─────────────────────────────────────────────────────

const HEX_SIZES = {
  xs: "w-6 h-6",
  sm: "w-8 h-8",
  md: "w-10 h-10",
  lg: "w-12 h-12",
  xl: "w-16 h-16",
} as const;

const HEX_PX = { xs: 24, sm: 32, md: 40, lg: 48, xl: 64 } as const;

const HEX_FONT = {
  xs: "text-[8px]",
  sm: "text-[10px]",
  md: "text-xs",
  lg: "text-sm",
  xl: "text-base",
} as const;

export type HexVariant = "teal" | "gold" | "blue";

export function HexagonVoterAvatar({
  src,
  initials,
  size = "md",
  variant = "teal",
  className,
  unoptimized,
}: {
  src?: string | null;
  /** Passed in by the caller, exactly as the original — callers differ
   *  (one letter in the rail, "??" for private signers, …). */
  initials: string;
  size?: keyof typeof HEX_SIZES;
  variant?: HexVariant;
  className?: string;
  /** Load the photo straight from its host, off `/_next/image` and its per-visitor firewall
   *  budget: for a surface that draws many small, already-small faces at once. */
  unoptimized?: boolean;
}) {
  const resolved = resolveAvatarSrc(src);
  return (
    <div className={cn(styles.hexRoot, HEX_SIZES[size], className)}>
      <div className={styles.hexMask}>
        <div
          className={`${styles.hexFill} ${HEX_FONT[size]}`}
        >
          {wellFormed(initials)}
        </div>
        {/* Fixed width/height, not fill+sizes: a fixed-size avatar only needs
            1x/2x candidates, not a srcset entry for every configured width. */}
        {resolved && (
          <AvatarPhoto src={resolved} alt="" width={HEX_PX[size]} height={HEX_PX[size]} loading="lazy" unoptimized={unoptimized} className={styles.hexImg} />
        )}
      </div>
      <svg className={styles.hexRing} viewBox="0 0 182 200" aria-hidden>
        {/* One shared outline per variant (HexagonGradientDefs) — the path is
            ~400 bytes and the page renders hundreds of these avatars. */}
        <use href={`#hex-ring-${variant}`} />
      </svg>
    </div>
  );
}

/**
 * The three ring gradients, defined ONCE per page (render it once, near the top).
 * The original mints a `useId` gradient per avatar; that needs a hook, and a
 * gradient defined inside a hidden tab panel stops resolving in Chromium. One
 * always-rendered, zero-size definition avoids both.
 */
export function HexagonGradientDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        <linearGradient id="hex-gradient-teal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#5eead4" />
          <stop offset="50%" stopColor="#14b8a6" />
          <stop offset="100%" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id="hex-gradient-gold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FCD34D" />
          <stop offset="50%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
        <linearGradient id="hex-gradient-blue" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7DD3FC" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        {(["teal", "gold", "blue"] as const).map((v) => (
          <path
            key={v}
            id={`hex-ring-${v}`}
            d="M98 4 L171 46 Q178 50 178 58 L178 142 Q178 150 171 154 L98 196 Q91 200 84 196 L11 154 Q4 150 4 142 L4 58 Q4 50 11 46 L84 4 Q91 0 98 4 Z"
            fill="none"
            stroke={`url(#hex-gradient-${v})`}
            strokeWidth={v === "teal" ? "2" : "3"}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <ChevronSymbol />
      </defs>
    </svg>
  );
}
