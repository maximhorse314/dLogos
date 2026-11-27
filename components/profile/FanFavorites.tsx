import React from "react";
import { LucideIcon } from "lucide-react";
import s from "@/app/(app)/profiles/[slug]/_components/fanProfile.module.css";

/**
 * The shell the fan profile's four favourites quadrants share — podcasts,
 * speakers, nominations, episodes.
 *
 * They were four copies of the same header-and-list markup, which is how the
 * "See all" control ended up in three slightly different places. The quadrants
 * still own their own rows (a podcast plate and a person circle are not the
 * same mark), but the chrome around them is declared once.
 */
export function FavoriteQuadrant({
  icon: Icon,
  title,
  count,
  expanded,
  onToggle,
  collapsedCount,
  tools,
  empty,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Rows this quadrant holds. Shown beside the title so the header states it once. */
  count: number;
  expanded: boolean;
  onToggle: () => void;
  /** How many rows render while collapsed — the toggle only appears past it. */
  collapsedCount: number;
  /** Quadrant-specific controls (Add, the episodes switch). */
  tools?: React.ReactNode;
  /** Rendered instead of the list when there is nothing. */
  empty: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className={s.quadHead}>
        <h3 className={s.quadTitle}>
          <Icon className="w-4 h-4" aria-hidden="true" />
          {title}
          {count > 0 && <span className={s.quadCount}>{count}</span>}
        </h3>
        <div className={s.quadTools}>
          {tools}
          {count > collapsedCount && (
            <button type="button" className={s.quadLink} onClick={onToggle}>
              {expanded ? "Show less" : `See all ${count}`}
            </button>
          )}
        </div>
      </div>

      {count > 0 ? <div className={s.rows}>{children}</div> : <p className={s.quadEmpty}>{empty}</p>}
    </div>
  );
}

/**
 * One favourite: its mark, a name, a quiet second line, and an optional
 * trailing control. `art` is a node rather than a src because the mark differs
 * per quadrant — a show wears square artwork, a person a round avatar.
 */
export function FavoriteRow({
  art,
  name,
  sub,
  action,
}: {
  art: React.ReactNode;
  name: React.ReactNode;
  sub?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <>
      {art}
      <div className={s.rowBody}>
        <span className={s.rowName}>{name}</span>
        {sub && <p className={s.rowSub}>{sub}</p>}
      </div>
      {action}
    </>
  );
}
