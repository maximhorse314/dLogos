"use client";

import React, { useEffect, useMemo, useState } from "react";
import { V3ActivityFeed } from "./V3ActivityFeed";
import type { ShareContext } from "./V3ShareModal";
import type { V3Activity } from "./types";
import s from "./liveBand.module.css";
import { isLive, newestActivity } from "@/lib/play/liveBand";

export { LIVE_WINDOW_MS, isLive, newestActivity } from "@/lib/play/liveBand";

interface V3LiveActivityBandProps {
  activities: V3Activity[];
  /** Opens the page's full activity list. */
  onAllActivity?: () => void;
  onShare?: (context: ShareContext) => void;
  speed?: number;
  disablePopover?: boolean;
  hideVoteTarget?: boolean;
  verbOverrides?: Partial<Record<string, string>>;
  /** Joined to a module under it (a page's Spin): square bottom corners, one slab. */
  attached?: boolean;
  className?: string;
}

/**
 * THE live band for the podcast, speaker and nomination pages: the page's own activity on one strip, on the page's
 * own card surface, light or dark with the app.
 * Only this page's rows, never the site's: a quiet page gets a quiet band, and the light along its top edge runs only
 * when the newest row is under two days old. No status label: the chips carry their own times. One component for all
 * three pages, so they cannot drift apart again.
 */
export function V3LiveActivityBand({
  activities,
  onAllActivity,
  onShare,
  speed = 34,
  disablePopover,
  hideVoteTarget,
  verbOverrides,
  attached = false,
  className = "",
}: V3LiveActivityBandProps) {
  const newest = useMemo(() => newestActivity(activities), [activities]);
  // Whether it is live depends on the viewer's clock, so it is decided after mount (g116): the server never guesses.
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    setLive(isLive(newest, Date.now()));
  }, [newest]);

  if (activities.length === 0 || !newest) return null;

  return (
    // No `dark` of its own: the band and the atoms inside it (the avatars' rings) take the page's theme.
    <div className={className}>
      <div className={`${s.band} ${attached ? s.attached : ""}`} data-live-band={live === null ? "pending" : live ? "live" : "latest"}>
        <div className={s.surface} aria-hidden />
        {live && <span className={s.sweep} aria-hidden data-live-sweep />}
        <div className={s.track}>
          <V3ActivityFeed
            activities={activities}
            onShare={onShare}
            speed={speed}
            disablePopover={disablePopover}
            hideVoteTarget={hideVoteTarget}
            verbOverrides={verbOverrides}
            tone="live"
          />
        </div>
        {onAllActivity && (
          <button type="button" onClick={onAllActivity} className={s.all} data-live-band-all>
            All activity
          </button>
        )}
      </div>
    </div>
  );
}
