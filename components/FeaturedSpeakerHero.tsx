"use client";

import React, { useEffect, useState } from "react";
import NextLink from "next/link";
import { Sparkles, Mic, Wand2 } from "lucide-react";

import Text from "@/components/ui/atoms/typography/Text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/v3";
import { cn } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";

import Image from "next/image";
const ROTATION_MS = 5000;

const formatNumber = (num: number) => {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
};

export interface FeaturedSpeakerCandidate {
  x_handle: string;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

interface FeaturedSpeakerHeroProps {
  speakers: FeaturedSpeakerCandidate[];
  className?: string;
}

/**
 * Rotating "Featured Speaker" hero card for /speakers.
 *
 * Mirrors the visual treatment of FeaturedPodcastHero but uses speaker data
 * (image, bio, vote count) and replaces the legacy hard-coded
 * "Get X on Y" rotator + single Mamdani spotlight section.
 */
export function FeaturedSpeakerHero({ speakers, className }: FeaturedSpeakerHeroProps) {
  const [index, setIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    if (index >= speakers.length && speakers.length > 0) setIndex(0);
  }, [speakers.length, index]);

  useEffect(() => {
    if (speakers.length <= 1 || isHovered) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % speakers.length);
    }, ROTATION_MS);
    return () => clearInterval(id);
  }, [speakers.length, isHovered]);

  const speaker = speakers[index];
  useEffect(() => setImageBroken(false), [speaker?.x_handle]);

  if (speakers.length === 0 || !speaker) return null;

  // Some seeded bios still contain literal `\n` escape sequences (e.g.
  // "The Human Serviette\n\nhttps://t.co/..."). Collapse those plus any
  // real newlines into single spaces so the description stays readable.
  const rawBio = speaker.bio?.trim() || "";
  const cleanedBio = rawBio
    .replace(/\\n+/g, " ")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const bio = cleanedBio || "A rising voice in the community. Vote to bring them onto your favorite podcast.";
  const href = profileUrl(speaker.x_handle);

  return (
    <section
      className={cn("w-full", className)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label="Featured speaker"
    >
      <GlassCard hover={false} className="overflow-hidden p-0">
        <div className="flex flex-col lg:flex-row gap-0">
          {/* Image side */}
          <div className="relative w-full lg:w-[360px] shrink-0">
            <NextLink href={href}>
              <div className="relative aspect-square lg:h-full overflow-hidden group">
                <Image
                  key={speaker.x_handle}
                  src={!imageBroken && speaker.image_url ? speaker.image_url : "/defaultProfile.jpg"}
                  alt={speaker.display_name}
                  fill
                  sizes="(min-width: 1024px) 360px, 100vw"
                  className="object-cover transition-all duration-700 group-hover:scale-105 animate-in fade-in"
                  onError={() => setImageBroken(true)}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-white/30 lg:dark:to-black/50 pointer-events-none" />
              </div>
            </NextLink>
          </div>

          {/* Content side — fixed min-height + flex-col stops layout from
              jumping when bios of different lengths rotate in. */}
          <div className="flex-1 p-6 lg:p-8 flex flex-col gap-4 lg:min-h-[360px]">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Badge className="bg-dld-gold2/15 text-dld-goldInk border border-dld-gold2/30 hover:bg-dld-gold2/25">
                  <Sparkles className="w-3 h-3 mr-1.5" />
                  Featured Speaker
                </Badge>
              </div>

              <NextLink href={href}>
                <h3
                  key={`title-${speaker.x_handle}`}
                  className="font-author text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white hover:text-dld-violet transition-colors cursor-pointer animate-in fade-in duration-500"
                >
                  {speaker.display_name}
                </h3>
              </NextLink>

              <Text
                key={`bio-${speaker.x_handle}`}
                variant="bodyM"
                className="text-gray-500 dark:text-gray-400 line-clamp-3 min-h-[4.5rem] animate-in fade-in duration-500"
              >
                {bio}
              </Text>
            </div>

            {/* Bottom row — pushed to bottom by mt-auto so rotation never
                drifts the CTA. Stats above, dots bottom-left, CTA bottom-right. */}
            <div className="mt-auto flex flex-col gap-4">
              <div className="flex items-center gap-4 text-sm text-gray-500 dark:text-gray-400">
                <span className="flex items-center gap-1.5">
                  <Mic className="w-4 h-4" />
                  Rising voice
                </span>
                <span className="flex items-center gap-1.5">
                  <Wand2 className="w-4 h-4" />
                  {formatNumber(speaker.votes_count)} votes
                </span>
              </div>

              <div className="flex items-center justify-between gap-4">
                {speakers.length > 1 ? (
                  <div className="flex items-center gap-2" role="tablist" aria-label="Featured speaker carousel">
                    {speakers.map((s, i) => (
                      <button
                        key={s.x_handle}
                        type="button"
                        role="tab"
                        aria-selected={i === index}
                        aria-label={`Show featured speaker ${i + 1}`}
                        onClick={() => setIndex(i)}
                        className={cn(
                          "h-1.5 rounded-full transition-all duration-300",
                          i === index
                            ? "w-8 bg-dld-violet"
                            : "w-2 bg-gray-300 dark:bg-dld-white/20 hover:bg-gray-400 dark:hover:bg-dld-white/30",
                        )}
                      />
                    ))}
                  </div>
                ) : (
                  <div />
                )}

                <NextLink href={href}>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="bg-dld-violet hover:bg-dld-violet/90 text-white border-0"
                  >
                    View Profile →
                  </Button>
                </NextLink>
              </div>
            </div>
          </div>
        </div>
      </GlassCard>
    </section>
  );
}

export default FeaturedSpeakerHero;
