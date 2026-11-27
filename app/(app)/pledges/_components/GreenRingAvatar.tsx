import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { wellFormed } from "@/app/_shared/lib/text";
import { twoInitials } from "@/app/_shared/primitives/avatars";

const SIZES = {
  sm: { outer: "w-8 h-8", text: "text-xs", px: 32 },
  md: { outer: "w-10 h-10", text: "text-sm", px: 40 },
} as const;

/**
 * Copy of `components/v3/V3Primitives`' `GreenRingAvatar` (a beneficiary
 * organization's ring), in the shared `GoldRingAvatar`'s shape: initials
 * always rendered underneath, the logo on top as an `AvatarPhoto`, which
 * is hidden if it fails (`ImageFallbacks`), so a broken logo shows the initials. `imageUrl` arrives
 * proxied (the dashboard proxies every.org logos, with no podcast fallback).
 */
export function GreenRingAvatar({
  name,
  imageUrl,
  size = "md",
}: {
  name: string;
  imageUrl?: string | null;
  size?: keyof typeof SIZES;
}) {
  const s = SIZES[size];
  return (
    <div className={`${s.outer} rounded-full bg-gradient-to-r from-emerald-300 via-emerald-400 to-emerald-600 p-[2px] flex-shrink-0`}>
      <div className="relative w-full h-full rounded-full bg-white dark:bg-gray-950 p-[2px]">
        <div className="w-full h-full rounded-full bg-gradient-to-br from-emerald-900/30 to-emerald-800/20 flex items-center justify-center">
          <span className={`${s.text} font-bold text-emerald-300`}>{wellFormed(twoInitials(name))}</span>
        </div>
        {imageUrl && (
          <AvatarPhoto
            src={imageUrl}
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
