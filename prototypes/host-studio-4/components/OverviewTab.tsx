"use client";

import React from "react";
import { BookTimeCard } from "./BookTimeCard";
import { ImpressionsBox } from "./ImpressionsBox";
import { JourneyRail } from "./JourneyRail";
import { MomentumBand } from "./MomentumBand";
import { NeedsAttention } from "./NeedsAttention";
import { SignalFeed } from "./SignalFeed";
import type { StudioTabId } from "./types";
import type { StudioState } from "./useStudio";

interface OverviewTabProps {
  studio: StudioState;
  onNavigate: (t: StudioTabId) => void;
  onReplayOnboarding: () => void;
}

/**
 * Overview v4.
 *
 * One fixed reading order, top to bottom: what needs you, how the show is
 * doing, what your fans just did — with the setup arc parked in a rail beside
 * the feed rather than competing with it.
 *
 * What changed from v3, and why:
 *  · The weighting toggle is gone. It only reordered the same blocks, and a
 *    control that rearranges the page is a worse answer than one order that
 *    is right.
 *  · The engagement tier ("Shaping") is gone. It scored the host on their own
 *    fans' behaviour, which is not something they can act on this morning.
 *  · The share kit is gone.
 *  · The vote widget moved into the journey rail, beside the checkbox that
 *    asks for it.
 *  · Team moved to Settings, which is where access belongs.
 *  · Impressions became a summary box rather than a section of its own, with
 *    the dLogos pages figure — the one we actually measure — leading it.
 */
export function OverviewTab({ studio, onNavigate, onReplayOnboarding }: OverviewTabProps) {
  return (
    <div className="space-y-8">
      <NeedsAttention studio={studio} onNavigate={onNavigate} />

      <MomentumBand studio={studio} impressionsAction={<ImpressionsBox studio={studio} />} />

      {/* The feed leads and the rail supports it: 340px is enough for the
          journey without the day's activity losing the wide column. */}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <SignalFeed studio={studio} />
        <JourneyRail studio={studio} onNavigate={onNavigate} onReplayOnboarding={onReplayOnboarding} />
      </div>

      <BookTimeCard />

    </div>
  );
}
