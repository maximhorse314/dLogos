"use client";

import { Check, Circle, LoaderCircle } from "lucide-react";
import type { PledgeProgressLine } from "@/lib/nominate/pledgeLogic";
import s from "../nominate.module.css";

/**
 * The checklist under the pledge button while a press runs (the 6-7 s wait looked broken with
 * only the button's label changing). Every line follows a real call in the island's `press`,
 * so it never ticks ahead of the work: see `pledgeProgressLines`.
 *
 * The wrapper is always mounted and opens by its grid row (0fr to 1fr), so the list grows in
 * rather than jumping the fine print down. The screen reader hears one sentence per phase from
 * the status line, not every icon swap.
 */
export function PledgeProgress({ lines }: { lines: PledgeProgressLine[] }) {
  const active = lines.find((line) => line.state === "active");
  return (
    <div className={s.pledgeProgress} data-open={lines.length > 0 || undefined} data-testid="pledge-progress">
      <div className={s.pledgeProgressInner}>
        <ol className={s.pledgeProgressList} aria-hidden={lines.length === 0 || undefined}>
          {lines.map((line) => (
            <li key={line.phase} className={s.pledgeProgressLine} data-state={line.state} data-phase={line.phase}>
              {/* Keyed on the state so each tick remounts and plays its small entrance. */}
              <span key={`mark-${line.state}`} className={s.pledgeProgressMark} aria-hidden="true">
                {line.state === "done" ? (
                  <Check size={14} strokeWidth={3} />
                ) : line.state === "active" ? (
                  <LoaderCircle size={15} className={s.pledgeSpin} />
                ) : (
                  <Circle size={12} />
                )}
              </span>
              <span key={`label-${line.state}`} className={s.pledgeProgressLabel}>{line.label}</span>
            </li>
          ))}
        </ol>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {active ? `${active.label}.` : ""}
      </p>
    </div>
  );
}
