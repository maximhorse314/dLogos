import type { ReactNode } from "react";
import type { NominationCardStats } from "@/lib/pledging/cardPrimaryStat";
import c from "./nominationCardStats.module.css";

/**
 * The nomination card's two-row stat area — the server copy of
 * `components/pledges/NominationCardStats.tsx`: row 1 the lead figure at the
 * host card's own size, row 2 one quiet line of whatever is left. The pledge
 * gate is applied by the caller (`withoutPledgeStats` from the host's
 * pledging-UI answer, resolved once on the server), not read from a hook here.
 *
 * Deviation: the top-backers / top-boosters hover on the money figures is not
 * rendered — it is a lazy TanStack fetch on hover (`NominationMoneyBadges`),
 * client state the budget (app-router-migration.md §10) doesn't spend per card.
 */
export interface CardStatsClasses {
  row?: string;
  numeral: string;
  label: string;
  meta?: string;
}

export function CardStats({
  stats,
  classes,
  weakVoteLead,
}: {
  stats: NominationCardStats;
  classes: CardStatsClasses;
  weakVoteLead?: ReactNode;
}) {
  const { lead } = stats;
  const numeralClasses = [classes.numeral, lead.kind === "pledged" ? c.gold : null].filter(Boolean).join(" ");

  return (
    <>
      <div className={classes.row} data-stat-lead={lead.kind}>
        {lead.kind !== "pledged" && weakVoteLead ? (
          <span className={classes.label}>{weakVoteLead}</span>
        ) : (
          <>
            <span className={numeralClasses}>{lead.value}</span>
            <span className={classes.label}>{lead.label}</span>
          </>
        )}
      </div>

      {/* Empty on a vote-only nomination, and it keeps its height either way. */}
      <div className={classes.meta ? `${c.meta} ${classes.meta}` : c.meta} data-stat-meta={stats.meta.length > 0 ? "filled" : "empty"}>
        {stats.meta.map((part, i) => (
          <span key={part.kind}>
            {i > 0 && (
              <span className={c.sep} aria-hidden="true">
                {" · "}
              </span>
            )}
            <span
              className={part.kind === "pledged" ? `${c.part} ${c.gold}` : part.kind === "boosted" ? `${c.part} ${c.boost}` : c.part}
              data-stat={part.kind}
            >
              {part.value} {part.word}
            </span>
          </span>
        ))}
      </div>
    </>
  );
}
