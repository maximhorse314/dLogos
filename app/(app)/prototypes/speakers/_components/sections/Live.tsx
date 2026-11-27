import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import type { LastHour } from "../../_lib/derive";
import { formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import { Bone } from "../Bone";
import { LiveFeed } from "../islands/LiveFeed";
import s from "../endgame.module.css";

/**
 * "14 actions in the last hour, including 6 votes, 3 pledges worth $1,350 and 2 questions." Shares
 * and follows count toward the total but are not named, so the named kinds can sum to less: hence
 * "including", never a colon that reads as the whole breakdown.
 */
function summary(h: LastHour): string {
  const pledges = h.pledges > 0 ? `${plural(h.pledges, "pledge", "pledges")} worth ${formatUsd(h.pledgedUsd)}` : "no pledges";
  return `${plural(h.total, "action", "actions")} in the last hour, including ${plural(h.votes, "vote", "votes")}, ${pledges} and ${plural(h.questions, "question", "questions")}.`;
}

/** Live (spec §3): the last hour in one line, then the feed. */
export async function LiveBody({ model }: { model: PageModel }) {
  const { lines, lastHour } = await loadSection(model, "live");
  return (
    <div className={cn(s.liveCard, s.card, s.reveal)} data-section-body>
      <div className={s.liveHead}>
        <span className={s.pulse} aria-hidden />
        <p className={s.liveSummary}>{summary(lastHour)}</p>
      </div>
      <LiveFeed lines={lines} speaker={model.research.identity.firstName} />
    </div>
  );
}

/** The streaming fallback: the summary line and seven rows. */
export function LiveSkeleton() {
  return (
    <div className={cn(s.liveCard, s.card)} aria-busy="true" aria-label="Loading live activity">
      <div className={s.liveHead}>
        <Bone className={s.boneLineM} />
      </div>
      <div className={s.liveBones}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <div key={i} className={s.boneLiveRow}>
            <Bone className={s.boneIcon} />
            <Bone className={s.boneLineL} />
          </div>
        ))}
      </div>
    </div>
  );
}
