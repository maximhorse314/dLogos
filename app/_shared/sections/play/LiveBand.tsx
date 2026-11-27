import type { V3Activity } from "@/lib/podcast/v3Types";
import { newestActivity } from "@/lib/play/liveBand";
import { ActivityFeed } from "@/app/_shared/sections/activity/ActivityFeed";
import { LiveSweep } from "./islands/LiveSweep";
import s from "./liveBand.module.css";

export interface LiveBandProps {
  activities: V3Activity[];
  speed?: number;
  disablePopover?: boolean;
  hideVoteTarget?: boolean;
  /** A chip's share button, wired to the page's own share dialog. Without it the chips offer no share. */
  shareAttrs?: (item: V3Activity) => Record<string, string>;
  /** "All activity": a scroll to the page's activity section, or the page's activity dialog (delegated attributes). */
  allActivity?: { href: string } | { attrs: Record<string, string> };
  /** Joined to a module under it (a page's Spin): square bottom corners, one slab. */
  attached?: boolean;
  className?: string;
}

/**
 * THE live band for the podcast, speaker and nomination pages — the App Router copy of
 * `components/podcast/v3/V3LiveActivityBand.tsx`, same markup, classes and module CSS. The page's own
 * activity on one strip, on the page's own card surface, light or dark with the app. Only this page's rows:
 * a quiet page gets a quiet band, and the light along its top edge runs only when the newest row is under two
 * days old. Server-rendered; whether it is live depends on the viewer's clock, so the one island (`LiveSweep`)
 * decides after mount and the server never guesses (`data-live-band="pending"` until then).
 */
export function LiveBand({
  activities,
  speed = 34,
  disablePopover,
  hideVoteTarget,
  shareAttrs,
  allActivity,
  attached = false,
  className = "",
}: LiveBandProps) {
  const newest = newestActivity(activities);
  if (activities.length === 0 || !newest) return null;

  return (
    // No `dark` of its own: the band and the atoms inside it take the page's theme.
    <div className={className} data-live-band-slot={attached || undefined}>
      <div className={`${s.band} ${attached ? s.attached : ""}`} data-live-band="pending">
        <div className={s.surface} aria-hidden />
        <LiveSweep newestAt={newest.createdAt} sweepClassName={s.sweep} />
        <div className={s.track}>
          <ActivityFeed
            activities={activities}
            speed={speed}
            disablePopover={disablePopover}
            hideVoteTarget={hideVoteTarget}
            shareAttrs={shareAttrs}
            tone="live"
          />
        </div>
        {allActivity &&
          ("href" in allActivity ? (
            <a href={allActivity.href} className={s.all} data-live-band-all>
              All activity
            </a>
          ) : (
            <button type="button" {...allActivity.attrs} className={s.all} data-live-band-all>
              All activity
            </button>
          ))}
      </div>
    </div>
  );
}
