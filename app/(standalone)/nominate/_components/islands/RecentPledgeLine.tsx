"use client";

import { useEffect, useState } from "react";
import { HandHeart, X } from "lucide-react";
import { PLEDGE_TAKEOVER_COPY as COPY, PLEDGE_TAKEOVER_LINES as LINES } from "@/lib/nominate/pledgeLogic";
import s from "../nominate.module.css";

export interface RecentPledge {
  name: string;
  amountCents: number;
}

const RECENT_PLEDGE_ROTATE_MS = 4000;

/**
 * One real, public, recent pledge at a time under the amounts ("Emma S. pledged $250"),
 * GoFundMe's social line. Rendered by the pledge frame's recent-backers hole (`PledgeFrame`), its
 * own chunk (`pledgeLazy.tsx`). Rotation runs on a timer (never rAF, g50), holds on reduced
 * motion, starts on the first entry so the server's paint and the first client render
 * agree, and the fan can dismiss it. Not a live region: it changes every four seconds
 * on its own, and announcing each change would interrupt whatever a screen reader is
 * reading on the step.
 *
 * THE LINE KEEPS ITS PLACE (the frame reserves it): with no public pledge it says so, and when the
 * board could not be read (`null`) it stays as an empty line rather than claim there are none.
 * Only the fan's own dismissal removes it.
 */
export function RecentPledgeLine({ pledges }: { pledges: RecentPledge[] | null }) {
  const [index, setIndex] = useState(0);
  const [hidden, setHidden] = useState(false);

  const count = pledges?.length ?? 0;
  useEffect(() => {
    if (count < 2 || hidden) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), RECENT_PLEDGE_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, hidden]);

  if (hidden) return null;
  if (!pledges?.length) {
    return (
      <div className={pledges ? s.pledgeRecentLine : `${s.pledgeRecentLine} invisible`} aria-hidden={pledges ? undefined : true} data-testid="pledge-recent-none">
        <HandHeart size={16} aria-hidden="true" className={s.pledgeRecentIcon} />
        <p className={`${s.pledgeRecentText} ${s.pledgeRecentNone}`}>{COPY.recentPledgesNone}</p>
      </div>
    );
  }
  const pledge = pledges[index % pledges.length];
  return (
    <div className={s.pledgeRecentLine} data-testid="pledge-recent-line">
      <HandHeart size={16} aria-hidden="true" className={s.pledgeRecentIcon} />
      <p key={index} className={s.pledgeRecentText}>
        {LINES.recentPledge(pledge.name, pledge.amountCents)}
      </p>
      <button type="button" className={s.pledgeRecentClose} aria-label={COPY.recentPledgesHide} onClick={() => setHidden(true)}>
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
