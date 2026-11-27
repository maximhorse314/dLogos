// components/admin/hub/sections/SpinPairingsPanel.tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LANE_LABEL, SPIN_LANES, type SpinLane } from "@/lib/spin/research/lanes";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import type { SpinRound } from "../types";

const C = HUB_COPY.spin;

/** Roughly what one Generate adds. */
const TARGET = 100;
/** Lanes per round: the service researches them at once (`SPIN_ROUND_MAX_LANES`). */
const PER_ROUND = 3;
/** Thin lanes are normal (people without a dLogos page are dropped), so allow extra rounds, never an endless loop. */
const MAX_ROUNDS = 8;

type Run = { id: string; lane: SpinLane; state: "running" | "done" | "failed"; added?: number; note?: string };
type Phase = "idle" | "running" | "done" | "failed";

/**
 * Spin's admin top-up, site-wide and for dLogos admins only (the Tools section renders it for no one else; the
 * Server Action refuses anyone else). Each round asks the hub's source for up to three lanes researched at once
 * (`generateSpinPairingsAction` → `services/spin/generate.ts`); rounds continue until about a hundred pairings have
 * landed, the admin stops, or the research account runs out of credit. One round at a time: the browser sends
 * Server Actions one by one. New pairings reach /spin when its cached pool's lifetime ends.
 */
export function SpinPairingsPanel() {
  const { source } = useHubData();
  const [phase, setPhase] = useState<Phase>("idle");
  const [runs, setRuns] = useState<Run[]>([]);
  const [round, setRound] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);

  // Leaving the Tools tab unmounts the panel: start no further round.
  useEffect(() => () => void (stop.current = true), []);

  async function generate() {
    stop.current = false;
    setStopping(false);
    setFailure(null);
    setRuns([]);
    setRound(0);
    setPhase("running");
    let added = 0;
    // Start from a different lane each time, so repeated runs do not always feed the same lanes first.
    const offset = Math.floor(Math.random() * SPIN_LANES.length);
    for (let n = 0; n < MAX_ROUNDS && added < TARGET && !stop.current; n++) {
      const lanes = Array.from({ length: PER_ROUND }, (_, i) => SPIN_LANES[(offset + n * PER_ROUND + i) % SPIN_LANES.length]);
      const ids = lanes.map((lane) => `${n}-${lane}`);
      setRound(n + 1);
      setRuns((prev) => [...prev, ...lanes.map((lane, i) => ({ id: ids[i], lane, state: "running" as const }))]);
      let result: SpinRound;
      try {
        result = await source.spinRound(lanes);
      } catch (err) {
        setRuns((prev) => prev.filter((r) => !ids.includes(r.id)));
        setFailure(err instanceof Error && err.message ? err.message : HUB_COPY.actionFailed);
        setPhase("failed");
        return;
      }
      setRuns((prev) =>
        prev.map((r) => {
          const i = ids.indexOf(r.id);
          const lane = i === -1 ? null : result.lanes.find((l) => l.lane === r.lane);
          if (!lane) return r;
          return lane.error ? { ...r, state: "failed", note: lane.message } : { ...r, state: "done", added: lane.added };
        })
      );
      added += result.added;
      if (result.storedTotal !== null) setTotal((t) => Math.max(t ?? 0, result.storedTotal ?? 0));
      const paused = result.lanes.find((l) => l.error === "out_of_credit");
      if (paused) {
        setFailure(paused.message);
        setPhase("failed");
        return;
      }
    }
    setPhase("done");
  }

  const added = runs.reduce((sum, r) => sum + (r.added ?? 0), 0);
  const running = phase === "running";

  return (
    <div className={h.toolPanel} data-testid="hub-spin-pairings" aria-busy={running}>
      <div className="flex flex-col gap-1">
        <span className={h.toolLabel}>{C.title}</span>
        <span className={h.toolDesc}>{C.hint}</span>
      </div>

      {phase === "idle" && <div className={h.toolPanelEmpty}>{C.empty}</div>}

      {runs.length > 0 && (
        <ul className={h.toolRuns} aria-label={C.title}>
          {runs.map((r) => (
            <li key={r.id} className={h.toolRun}>
              <span>{LANE_LABEL[r.lane]}</span>
              {r.state === "running" && (
                <span className={h.toolRunState}>
                  <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden />
                  {C.researching}
                </span>
              )}
              {r.state === "done" && <span className={`${h.toolRunState} ${r.added ? h.toolRunAdded : ""}`}>{C.added(r.added ?? 0)}</span>}
              {r.state === "failed" && <span className={`${h.toolRunState} ${h.toolRunFailed}`}>{r.note}</span>}
            </li>
          ))}
        </ul>
      )}

      {failure && (
        <div className={`${h.notice} ${h.noticeWarn}`} role="alert">
          {failure}
        </div>
      )}

      <div className={h.toolFoot}>
        <p className={h.sectionHint} aria-live="polite">
          {running ? `${C.round(round)} · ${C.running(added)}` : phase === "idle" ? "" : C.summary(added, total)}
        </p>
        {running ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={stopping}
            onClick={() => {
              stop.current = true;
              setStopping(true);
            }}
          >
            {stopping ? C.stopping : C.stop}
          </Button>
        ) : (
          <Button type="button" size="sm" onClick={() => void generate()}>
            {phase === "failed" ? C.tryAgain : phase === "done" ? C.generateMore : C.generate}
          </Button>
        )}
      </div>
    </div>
  );
}
