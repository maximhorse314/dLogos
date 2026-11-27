import { activityVerb, relativeAge, type NominationActivity } from "@/lib/nomination/activityTypes";
import t from "./activityTicker.module.css";

/** The most lines a ticker cycles — one keyframe set per count in the stylesheet. */
const MAX_LINES = 4;

/**
 * A nomination's own live activity, one line at a time — the server copy of
 * `components/nomination/NominationActivityTicker.tsx`. Every line is
 * rendered (all in one grid cell) and the rotation is a CSS animation, so the
 * ticker costs no JS per card. Ages resolve against the payload's `asOf`,
 * never the wall clock, so server and client agree.
 */
export function ActivityTicker({
  activity,
  asOf,
  reserveHeight = true,
  size = "grid",
  className,
}: {
  activity: readonly NominationActivity[] | undefined;
  asOf: string | undefined;
  reserveHeight?: boolean;
  size?: "grid" | "rail";
  /** A surface's own spacing (the home featured slide); the shared box stays as it is. */
  className?: string;
}) {
  const rows = (activity ?? []).filter((row) => activityVerb(row.kind) !== null).slice(0, MAX_LINES);
  const classes = [t.ticker, size === "rail" ? t.tickerRail : null, reserveHeight ? null : t.tickerFlat, className]
    .filter(Boolean)
    .join(" ");

  if (rows.length === 0 || !asOf) {
    if (!reserveHeight) return null;
    return <div className={classes} data-nomination-activity="empty" aria-hidden="true" />;
  }

  return (
    <div className={classes} data-nomination-activity="live" data-lines={rows.length}>
      {rows.map((row, i) => (
        <span
          key={row.id}
          className={t.line}
          style={{ "--tick-i": String(i) } as React.CSSProperties}
          aria-hidden={i !== 0}
        >
          <span className={t.name}>{row.actorName}</span> {activityVerb(row.kind)}
          <span className={t.age}>{relativeAge(row.createdAt, asOf)}</span>
        </span>
      ))}
    </div>
  );
}
