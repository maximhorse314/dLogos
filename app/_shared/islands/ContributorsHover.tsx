"use client";

import { useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatCents } from "@/lib/pledging/shared";
import { loadTopContributors, type TopContributor } from "@/app/_shared/pledges/actions";
import s from "@/app/_shared/styles/nominationMoneyBadges.module.css";

/**
 * A money badge's "Top backers" / "Top boosters" hover — `NominationMoneyBadges`'
 * `ContributorsHover`, around a server-rendered badge. One read on the first open
 * only (a board must not fan out on mount): the `loadTopContributors` Server Action
 * over `services/pledges` / `services/boosts`, same aggregation, same card. A failed
 * read shows the quiet state. Plain state, one latch per badge.
 */

export function ContributorsHover({
  kind,
  podcastId,
  nomineeProfileId,
  children,
}: {
  kind: "pledge" | "boost";
  podcastId: string;
  nomineeProfileId: string;
  children: ReactNode;
}) {
  const [top, setTop] = useState<TopContributor[] | null>(null);
  const [asked, setAsked] = useState(false);

  const onOpenChange = (open: boolean) => {
    if (!open || asked) return;
    setAsked(true);
    loadTopContributors({ kind, podcastId, nomineeProfileId }).then(
      (result) => setTop(result.success ? result.data : []),
      () => setTop([]),
    );
  };

  return (
    <Tooltip onOpenChange={onOpenChange} delayDuration={150}>
      <TooltipTrigger asChild>
        <span tabIndex={0} className={s.trigger}>
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className={s.tip}>
        <p className={s.tipTitle}>{kind === "pledge" ? "Top backers" : "Top boosters"}</p>
        {top === null ? (
          <p className={s.tipQuiet}>Loading…</p>
        ) : top.length === 0 ? (
          /* Real state, not an error: every contributor of this kind chose privacy. */
          <p className={s.tipQuiet}>Contributors are not shown by choice.</p>
        ) : (
          <ul className={s.tipList}>
            {top.map((contributor, index) => (
              <li key={`${contributor.name}-${index}`} className={s.tipRow}>
                <span className={s.tipName}>{contributor.name}</span>
                <span className={s.tipAmount}>{formatCents(contributor.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
