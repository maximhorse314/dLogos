"use client";

import { useEffect, useState } from "react";
import { TextBone } from "@/app/_shared/primitives/SectionSkeleton";
import s from "../nominate.module.css";
import type { PledgeTitlePair } from "@/lib/nominate/pledgeLogic";

const ROTATE_MS = 5_000;

/**
 * The pledge step's headline, rotating as a pair (title + subtext) every 5s (item 19).
 *
 * The first pair is what the server renders, and the index starts at 0 on the client
 * too, so hydration never changes it (g116); the rotation starts in an effect. Reduced
 * motion holds the first pair. The h1 carries a fixed `aria-label`, so assistive tech
 * hears one stable heading rather than a new one every five seconds, and the subtext is
 * not a live region for the same reason.
 *
 * `pairs` comes from `pledgeTitlePairs`, which already drops a pair whose facts are
 * unknown, so nothing here decides what is true. `pending` (the frame before the step's data):
 * the subtexts pulse and nothing rotates.
 */
export function PledgeTitle({ pairs, pending = false }: { pairs: PledgeTitlePair[]; pending?: boolean }) {
  const [index, setIndex] = useState(0);
  const count = pairs.length;

  useEffect(() => {
    if (pending || count < 2) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setIndex((current) => current + 1), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, pending]);

  // The pairs can shrink when the amount changes (the earmark pair needs one).
  const current = count ? index % count : -1;
  if (current < 0) return null;

  /* Every pair is laid out in one grid cell and only the current one is visible, so the block is
     the tallest pair's height at any width: a swap never moves what is below it. */
  return (
    <div className={s.pledgeTitleStack} data-testid="pledge-title">
      {pairs.map((pair, i) => (
        <div key={i} className={s.pledgeTitleLayer} aria-hidden={i === current ? undefined : true} data-on={i === current || undefined}>
          {i === current ? (
            <h1 className={s.stepTitlePledge} aria-label="Make a pledge">
              <span key={pair.title} className={s.pledgeTitleSwap}>
                {pair.title}
              </span>
            </h1>
          ) : (
            <div className={s.stepTitlePledge}>{pair.title}</div>
          )}
          <p className={`${s.stepSub} ${s.stepSubLead}`}>
            {pending ? (
              <TextBone text={pair.subtext} />
            ) : (
              <span key={pair.subtext} className={s.pledgeTitleSwap}>
                {pair.subtext}
              </span>
            )}
          </p>
        </div>
      ))}
    </div>
  );
}
