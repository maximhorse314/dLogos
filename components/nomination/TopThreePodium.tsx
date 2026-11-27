"use client";

import React from "react";
import { GoldRingAvatar, PodcastGradientBorder, RankBadge } from "@/components/v3";
import { imageUrlOr } from "@/lib/images/renderable";
import { cn, getInitials } from "@/utils/utils";
import type { PodiumItem } from "@/lib/play/podium";

/**
 * The three most-voted at the top right of a hero: guests on a podcast page (gold rings), shows on a speaker page
 * (violet plates). 2nd, 1st, 3rd from left to right, the leader larger in the middle. Each place is its mark, the
 * leaderboard's rank medal on the mark's top-left corner, and its vote count, nothing else: the leader's count is set
 * in full ink, and names live in each place's tooltip and in the button's label, so a long name never has to be cut
 * to fit. The whole podium is one button to the full ranking.
 */

export { pickTopThree, type PodiumItem } from "@/lib/play/podium";

type Place = 1 | 2 | 3;

// Left to right on the podium: 2nd, 1st, 3rd.
const PODIUM_ORDER: Place[] = [2, 1, 3];
const ORDINAL: Record<Place, string> = { 1: "1st", 2: "2nd", 3: "3rd" };
// Outer mark size in px. Every slot is kept, filled or not, so the leader stays centred over the page's main button.
const MARK_PX: Record<Place, number> = { 1: 64, 2: 48, 3: 48 };
const SLOT: Record<Place, string> = { 1: "w-16", 2: "w-12", 3: "w-12" };
// A show plate's gradient ring and spacer add 5px on each side of the artwork.
const PLATE_INSET_PX = 10;

const count = new Intl.NumberFormat("en-US");

interface TopThreePodiumProps {
  /** Already the top three, best first (see pickTopThree). */
  items: PodiumItem[];
  kind: "person" | "show";
  /** What the button does, read after the three places: "See the guest ranking". */
  openLabel: string;
  onOpen: () => void;
  loading?: boolean;
}

export function TopThreePodium({ items, kind, openLabel, onOpen, loading }: TopThreePodiumProps) {
  const top = items.slice(0, 3);

  if (top.length === 0) {
    if (!loading) return null;
    return (
      <div data-testid="podium-loading" role="status" aria-busy="true" aria-label="Loading the top three" className={ROW}>
        {PODIUM_ORDER.map((place) => (
          <span key={place} className={cn(PLACE, SLOT[place])}>
            <span
              className={cn("animate-pulse bg-gray-200 dark:bg-dld-white/10", kind === "person" ? "rounded-full" : "rounded-xl")}
              style={{ width: MARK_PX[place], height: MARK_PX[place] }}
            />
            <span className="h-4 w-7 animate-pulse rounded bg-gray-200 dark:bg-dld-white/10" />
          </span>
        ))}
      </div>
    );
  }

  const label = `${top.map((n, i) => `${ORDINAL[(i + 1) as Place]} ${n.name}, ${count.format(n.votes)} ${n.votes === 1 ? "vote" : "votes"}`).join("; ")}. ${openLabel}.`;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className={cn(ROW, "group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/60 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent")}
      data-podium={kind}
    >
      {PODIUM_ORDER.map((place) => {
        const item = top[place - 1];
        if (!item) return <span key={place} aria-hidden data-podium-empty className={SLOT[place]} />;
        return (
          <span key={place} data-testid="podium-place" data-place={place} title={item.name} className={cn(PLACE, SLOT[place])}>
            <span className="relative transition-transform duration-200 group-hover:-translate-y-0.5">
              {kind === "person" ? (
                <GoldRingAvatar name={item.name} imageUrl={item.imageUrl} size={place === 1 ? "xl" : "lg"} />
              ) : (
                <ShowMark name={item.name} imageUrl={item.imageUrl} size={MARK_PX[place] - PLATE_INSET_PX} />
              )}
              <RankBadge
                rank={place}
                size={place === 1 ? "md" : "sm"}
                aria-hidden
                data-podium-rank
                className="absolute -left-1 -top-1 ring-2 ring-white dark:ring-gray-950"
              />
            </span>
            <span
              data-podium-votes
              className={cn(
                "whitespace-nowrap text-xs leading-4 tabular-nums",
                place === 1 ? "font-semibold text-gray-900 dark:text-white" : "font-medium text-gray-500 dark:text-gray-400"
              )}
            >
              {count.format(item.votes)}
            </span>
          </span>
        );
      })}
    </button>
  );
}

function ShowMark({ name, imageUrl, size }: { name: string; imageUrl: string | null; size: number }) {
  const [broken, setBroken] = React.useState(false);
  const src = imageUrl ? imageUrlOr(imageUrl, "") : "";
  return (
    <PodcastGradientBorder>
      {src && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" width={size} height={size} className="block rounded-[7px] object-cover" style={{ width: size, height: size }} onError={() => setBroken(true)} />
      ) : (
        <span
          className={cn("flex items-center justify-center rounded-[7px] bg-dld-violet/15 font-semibold text-dld-violet", size > 40 ? "text-base" : "text-xs")}
          style={{ width: size, height: size }}
        >
          {getInitials(name)}
        </span>
      )}
    </PodcastGradientBorder>
  );
}

// One row, bottom-aligned: the larger leader stands taller and the three counts share a baseline. Centred over the
// page's main button on the phone and on desktop alike.
const ROW = "flex items-end justify-center gap-4 self-center";
const PLACE = "flex flex-col items-center gap-1.5";
