import s from "@/app/_shared/styles/explore.module.css";
import { formatCount } from "../../lib/browseLogic";
import { skeletonId, skeletonTarget, TextBone } from "../../primitives/SectionSkeleton";

export interface HeroStat {
  n: number;
  label: string;
}

/**
 * The hero's counters row (the site's totals, built at deploy). Zero totals mean the read failed,
 * not an empty platform: the row hides rather than opening the page on four zeros.
 */
export function HeroStats({ stats, votes }: { stats: HeroStat[]; votes: number }) {
  if (votes <= 0) return null;
  return (
    <div className={s.heroStats} {...skeletonTarget("stats")}>
      {stats.map((stat) => (
        <div key={stat.label}>
          <div className={s.statN}>{formatCount(stat.n)}</div>
          <div className={s.statL}>{stat.label}</div>
        </div>
      ))}
    </div>
  );
}

/** The row while the totals stream: each label under a number's bone. */
export function HeroStatsSkeleton({ labels }: { labels: string[] }) {
  return (
    <div className={s.heroStats} {...skeletonId("stats")} aria-hidden="true">
      {labels.map((label) => (
        <div key={label}>
          <div className={s.statN}>
            <TextBone text="00,000" />
          </div>
          <div className={s.statL}>{label}</div>
        </div>
      ))}
    </div>
  );
}
