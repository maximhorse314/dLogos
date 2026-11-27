"use client";

import React, { useCallback, useState } from "react";
import { isGenericFallbackUrl } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { imageUrlOr } from "@/lib/images/renderable";
import { getAvatarImageUrl, getInitials } from "@/utils/utils";
import s from "./welcome.module.css";

/**
 * The welcome modal's shared marks: the gold of a person, the violet of a show, one way to
 * draw a face, and the "?" for the half the fan picks. Both designs (classic and mascot) draw
 * their marks through here, so a photo that fails or loads slowly behaves the same in either.
 */

export const GOLD_RING = "linear-gradient(90deg, #947845, #ffcc5f, #e0c995)";
export const VIOLET_PLATE = "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)";

/** A person or a show ready to draw: a name and a drawable src; null is the fan's pick ("?"). */
export type WelcomeMark = { name: string; src: string | null } | null;

/** The "?" standing for the half the fan picks, in the mark's own colour. It breathes. */
export function MysteryGlyph({ kind, className }: { kind: "person" | "show"; className: string }) {
  return (
    <span className={`font-author font-semibold leading-none ${kind === "person" ? "text-[#ffcc5f]" : "text-[#c4b8ff]"} ${s.mystery} ${className}`}>
      ?
    </span>
  );
}

/** A drawable URL through our proxy, or null (initials) for a missing or stock placeholder. */
export function proxied(url: string | null | undefined, person = false): string | null {
  const resolved = person ? getAvatarImageUrl(url) : url;
  if (!resolved || isGenericFallbackUrl(resolved)) return null;
  return imageUrlOr(resolved, "") || null;
}

/**
 * Initials underneath, the photo fading in over them once it has actually decoded. A slow proxy
 * then reads as initials rather than an empty ring, and a failed image simply never appears. The
 * ref check catches a cached image that decoded before React attached onLoad.
 */
export function Face({ src, name, textClass }: { src: string | null; name: string; textClass: string }) {
  // Keyed by the src itself, so a new photo starts hidden without a reset effect (which would
  // run after the ref check below and hide a cached photo that had already decoded).
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const ref = useCallback(
    (node: HTMLImageElement | null) => {
      if (!node?.complete || !src) return;
      if (node.naturalWidth > 0) setLoadedSrc(src);
      else setFailedSrc(src);
    },
    [src],
  );
  const loaded = !!src && loadedSrc === src;
  const failed = !!src && failedSrc === src;
  return (
    <>
      <span className={`font-author font-semibold text-white/80 ${textClass}`}>{getInitials(name)}</span>
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={ref}
          src={src}
          alt=""
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`}
          style={{ objectPosition: "50% 20%" }}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </>
  );
}
