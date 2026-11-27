import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";
import s from "./FanStack.module.css";

/**
 * Server copy of `HexagonFanStack` (`components/ui/molecules/HexagonFanStack/`),
 * same geometry and styles. The Radix tooltip becomes a CSS hover/focus
 * bubble with the original's ink-pill classes; the `onError`/`onLoad` initials
 * swap becomes initials painted under the image. Everything is styled from
 * `FanStack.module.css` — the children of a fan by position, the size-derived
 * geometry through CSS variables set once on the stack.
 */

export interface Fan {
  id?: string | number;
  name: string;
  imageUrl?: string | null;
  amountCents?: number | null;
  isPrivate?: boolean;
}

const HEIGHT_RATIO = 57 / 50;
const OVERLAP_RATIO = 14 / 50;
const MAT_RATIO = 3 / 50;
const RING_RATIO = 6 / 50;

// Copied from HexagonFanStack.tsx (it imports client-only modules).
function getFanInitials(name: string): string {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toUpperCase();
  return Array.from(initials).slice(0, 2).join("") || "?";
}

function formatFanAmount(amountCents: number): string {
  const dollars = amountCents / 100;
  const whole = amountCents % 100 === 0;
  return `$${dollars.toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

/**
 * One fan. Every child is styled from `.fan` by position (`FanStack.module.css`)
 * and every size from the stack's CSS variables: a fan is painted many times
 * per page and each class or style attribute is paid twice (HTML + RSC payload).
 */
function FanHex({ fan, size }: { fan: Fan; size: number }) {
  const isPrivate = Boolean(fan.isPrivate);
  const displayName = isPrivate ? "A private backer" : fan.name;
  const amount =
    typeof fan.amountCents === "number" && Number.isFinite(fan.amountCents) ? formatFanAmount(fan.amountCents) : null;
  const label = amount ? `${displayName}, ${amount}` : displayName;
  const src = isPrivate ? null : resolveAvatarSrc(fan.imageUrl);

  return (
    <div
      data-testid="fan-hex"
      data-private={isPrivate ? "true" : undefined}
      tabIndex={0}
      role="img"
      aria-label={label}
      className={s.fan}
    >
      <span data-testid="fan-hex-mat" aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true">
        <span>{isPrivate ? "·" : getFanInitials(fan.name)}</span>
        {src ? <AvatarPhoto src={src} alt="" width={size} height={size} loading="lazy" /> : null}
      </span>
      {/* Radix TooltipContent side="top" sideOffset={8}, as CSS. */}
      <span role="tooltip" aria-hidden="true">
        {displayName}
        {amount ? (
          <>
            {", "}
            <b>{amount}</b>
          </>
        ) : null}
      </span>
    </div>
  );
}

export function FanStack({
  fans,
  size = 40,
  max,
  gapColor,
  totalCount,
  ariaLabel = "Fans",
}: {
  fans: Fan[];
  size?: number;
  max?: number;
  gapColor?: string;
  totalCount?: number;
  ariaLabel?: string;
}) {
  if (fans.length === 0) return null;

  const visible = typeof max === "number" && max > 0 ? fans.slice(0, max) : fans;
  const total = typeof totalCount === "number" ? totalCount : fans.length;
  const overflow = Math.max(0, total - visible.length);

  // The original's per-fan geometry, computed once for the stack.
  const vars = {
    "--fan-w": `${size}px`,
    "--fan-h": `${Math.round(size * HEIGHT_RATIO)}px`,
    "--fan-overlap": `${-Math.round(size * OVERLAP_RATIO)}px`,
    "--fan-ring": `${Math.max(2, Math.round(size * MAT_RATIO))}px`,
    "--fan-core": `${Math.max(4, Math.round(size * RING_RATIO))}px`,
    "--fan-font": `${Math.max(8, Math.round((size * 12) / 50))}px`,
    "--fan-font-private": `${Math.max(8, Math.round((size * 14) / 50))}px`,
    ...(gapColor ? { "--fan-stack-gap": gapColor } : {}),
  } as React.CSSProperties;

  return (
    <div data-testid="hexagon-fan-stack" aria-label={ariaLabel} className={s.stack} style={vars}>
      {visible.map((fan, index) => (
        <FanHex key={fan.id ?? `${fan.name}-${index}`} fan={fan} size={size} />
      ))}
      {overflow > 0 ? (
        <div data-testid="fan-hex-overflow" role="img" aria-label={`+${overflow} more`} className={s.more}>
          <span aria-hidden="true" />
          <span aria-hidden="true" />
          <span aria-hidden="true">
            <span>+{overflow}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
