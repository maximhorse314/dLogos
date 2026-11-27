"use client";

import React from "react";
import Image from "next/image";
import NextLink from "next/link";
import { Plus } from "lucide-react";
import { initialsFromName } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";

interface HostInput {
  handle: string;
  name: string;
  image_url?: string | null;
}

export interface HostsAvatarStackProps {
  hosts: Array<HostInput | null>;
  isAdmin: boolean;
  onAddClick?: () => void;
}

const SLOT_BASE =
  "absolute -bottom-2 -right-2 pointer-events-auto flex items-center";

/** Resolve `/{handle}` href for the dLogos profile page (matches the link
 *  used by the big speaker avatar in HeroSection). dLogos.xyz URL handles
 *  are passed through verbatim. */
function profileHref(handle: string): string {
  if (/^https?:\/\//i.test(handle)) return handle;
  if (/dlogos\.xyz/i.test(handle)) {
    return handle.startsWith("http") ? handle : `https://${handle}`;
  }
  return `/${handle.replace(/^@/, "")}`;
}

function GoldRing({
  src,
  name,
  size = "md",
}: {
  src?: string | null;
  name: string;
  size?: "md" | "sm";
}) {
  const sizeClass =
    size === "md" ? "w-12 h-12 md:w-14 md:h-14" : "w-10 h-10 md:w-12 md:h-12";
  // Matches sizeClass's largest breakpoint (md: 56px, sm: 48px) rather than the
  // previous flat 80px, which over-requested for every instance.
  const px = size === "md" ? 56 : 48;
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const broken = !!src && failedSrc === src;
  const proxiedSrc = src ? imageUrlOr(src, "") : src;
  const showImage = !!proxiedSrc && !broken;
  return (
    <div className={`relative ${sizeClass}`}>
      <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px] shadow-lg">
        <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
          {showImage && proxiedSrc ? (
            <Image
              src={proxiedSrc}
              alt={name}
              width={px}
              height={px}
              loading="lazy"
              className="w-full h-full object-cover rounded-full"
              onError={() => setFailedSrc(src ?? null)}
            />
          ) : (
            <div className="w-full h-full rounded-full bg-gradient-to-br from-amber-900/30 to-amber-800/20 text-dld-goldInk flex items-center justify-center font-semibold text-sm">
              {initialsFromName(name)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function HostsAvatarStack({
  hosts,
  isAdmin,
  onAddClick,
}: HostsAvatarStackProps) {
  const filled = hosts.filter((h): h is HostInput => !!h);

  // Empty state.
  if (filled.length === 0) {
    if (!isAdmin) return null;
    return (
      <button
        type="button"
        onClick={onAddClick}
        aria-label="Add host"
        title="Add host"
        className={`${SLOT_BASE}`}
      >
        <div className="relative w-12 h-12 md:w-14 md:h-14">
          <div
            className="absolute inset-0 rounded-full p-[2px] shadow-lg"
            style={{
              background:
                "linear-gradient(135deg, #fbbf24, #f59e0b, #d97706)",
            }}
          >
            <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
              <div className="w-full h-full rounded-full border-2 border-dashed border-dld-gold2/60 flex items-center justify-center text-dld-goldInk">
                <Plus className="w-5 h-5" />
              </div>
            </div>
          </div>
        </div>
      </button>
    );
  }

  // 1 host.
  if (filled.length === 1) {
    const h = filled[0];
    return (
      <div className={SLOT_BASE}>
        <NextLink
          href={profileHref(h.handle)}
          className="block hover:scale-105 transition-transform"
        >
          <GoldRing src={h.image_url ?? undefined} name={h.name} />
        </NextLink>
      </div>
    );
  }

  // 2 hosts: stack with second offset to the left so both faces show.
  const [a, b] = filled;
  return (
    <div className={SLOT_BASE}>
      <NextLink
        href={profileHref(a.handle)}
        className="block hover:scale-105 transition-transform"
      >
        <GoldRing src={a.image_url ?? undefined} name={a.name} size="sm" />
      </NextLink>
      <NextLink
        href={profileHref(b.handle)}
        className="block hover:scale-105 transition-transform -ml-4"
      >
        <GoldRing src={b.image_url ?? undefined} name={b.name} size="sm" />
      </NextLink>
    </div>
  );
}
