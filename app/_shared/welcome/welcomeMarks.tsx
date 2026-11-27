"use client";

import React, { useCallback, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { isGenericFallbackUrl } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { getAvatarImageUrl, getInitials } from "@/utils/utils";
import s from "./welcome.module.css";
import { imageUrlOr } from "@/lib/images/renderable";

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

/** A drawable URL for next/image (imageUrlOr), or null (initials) for a missing or stock placeholder. */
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
        <Image
          ref={ref}
          src={src}
          alt=""
          fill
          sizes="80px"
          className={`object-cover transition-opacity duration-500 ${loaded ? "opacity-100" : "opacity-0"}`}
          style={{ objectPosition: "50% 20%" }}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </>
  );
}

/**
 * The person (gold ring) or the show (violet plate), large, with its glow. The welcome's classic
 * hero and the Champion Hub modal both draw it (the original exports it from `WelcomeModal`; it
 * lives here so the Hub's lazy chunk does not carry the whole welcome shell).
 */
export function PairMark({ mark, kind, delay, animate }: { mark: WelcomeMark; kind: "person" | "show"; delay: number; animate: boolean }) {
  const round = kind === "person";
  return (
    <motion.span
      initial={animate ? { scale: 0.6, opacity: 0, y: 8 } : false}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 20, delay }}
      className={`relative block h-[68px] w-[68px] flex-none p-[3px] sm:h-[76px] sm:w-[76px] ${round ? "rounded-full" : "rounded-[18px]"} ${
        round ? "shadow-[0_0_44px_-6px_rgba(255,204,95,0.75)]" : "shadow-[0_0_44px_-6px_rgba(130,107,255,0.9)]"
      }`}
      style={{ background: round ? GOLD_RING : VIOLET_PLATE }}
      aria-hidden="true"
      data-welcome-mark={kind}
      data-welcome-mystery={mark === null ? "" : undefined}
    >
      <span className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-[#1c1240] ${round ? "rounded-full" : "rounded-[15px]"}`}>
        {mark === null ? <MysteryGlyph kind={kind} className="text-[34px]" /> : <Face src={mark.src} name={mark.name} textClass="text-[22px]" />}
      </span>
    </motion.span>
  );
}

/** An act tile's hover ring and icon tint, by family. Shared with the Champion Hub modal. */
export const ACT_TINTS = {
  violet: {
    ring: "hover:ring-[#826bff]/60 hover:shadow-[0_0_32px_-8px_rgba(130,107,255,0.8)]",
    tint: "bg-gradient-to-br from-[#a594ff] to-[#6d4fe6] text-white",
  },
  gold: {
    ring: "hover:ring-[#ffcc5f]/50 hover:shadow-[0_0_32px_-8px_rgba(255,204,95,0.6)]",
    tint: "bg-gradient-to-br from-[#ffe08a] to-[#e0a93a] text-[#2a1c05]",
  },
  emerald: {
    ring: "hover:ring-emerald-300/50 hover:shadow-[0_0_32px_-8px_rgba(52,211,153,0.6)]",
    tint: "bg-gradient-to-br from-emerald-300 to-emerald-500 text-[#06281c]",
  },
  sky: {
    ring: "hover:ring-sky-300/50 hover:shadow-[0_0_32px_-8px_rgba(125,211,252,0.6)]",
    tint: "bg-gradient-to-br from-sky-300 to-sky-500 text-[#04202e]",
  },
} as const;
