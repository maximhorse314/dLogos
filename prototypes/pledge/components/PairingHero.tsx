"use client";

import React from "react";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { imageUrlOr } from "@/lib/images/renderable";
import type { PotPairing } from "./types";

interface PairingHeroProps {
  pairing: PotPairing;
}

/**
 * The real nomination page's hero, faithfully: "Get {guest} on {show}" in
 * display type, then the centered LARGE glowing pair — gold-halo guest,
 * blinker arrows, violet-halo podcast tile. The glow is the page's visual
 * signature; sizes match the live page (~10rem portraits).
 */
export function PairingHero({ pairing }: PairingHeroProps) {
  return (
    <header className="pt-8 sm:pt-10">
      <h1 className="font-author text-4xl font-bold leading-[1.12] tracking-tight text-gray-900 dark:text-white sm:text-5xl">
        Get {pairing.guestName} on {pairing.showName}
      </h1>

      <div className="flex items-center justify-center gap-8 py-12 sm:gap-14 sm:py-16">
        <div
          className="rounded-full"
          style={{ boxShadow: "0 0 70px 18px rgba(255, 204, 95, 0.22)" }}
        >
          <GoldRingAvatar
            name={pairing.guestName}
            imageUrl={imageUrlOr(pairing.guestImageUrl)}
            size="xl"
            className="!h-40 !w-40 sm:!h-44 sm:!w-44"
          />
        </div>
        <BlinkerArrow size="lg" />
        <div
          className="rounded-2xl"
          style={{ boxShadow: "0 0 70px 18px rgba(130, 107, 255, 0.35)" }}
        >
          <PodcastGradientBorder>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrlOr(pairing.showImageUrl)}
              alt={pairing.showName}
              className="h-[150px] w-[150px] rounded-[10px] object-cover sm:h-[166px] sm:w-[166px]"
            />
          </PodcastGradientBorder>
        </div>
      </div>
    </header>
  );
}
