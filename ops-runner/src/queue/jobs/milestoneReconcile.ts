import { log } from "../../log";
import { errorMessage } from "../../errorMessage";
import { defineBackgroundJob } from "../defineBackgroundJob";
import {
  reapStaleMilestonePosts,
  reconcileAmbiguousPosts,
  type ReconcileDeps,
  type ReconcileReport,
} from "../../services/milestones/reconcile";

export const MILESTONE_RECONCILE_TYPE = "milestone-reconcile";

export interface MilestoneReconcileBody {
  requestedBy?: string;
}

interface MilestoneReconcilePayload extends MilestoneReconcileBody {
  jobId: string;
}

/** The sweep's report plus the rows this run rescued INTO it. */
export interface MilestoneReconcileResult extends ReconcileReport {
  reaped: number;
}

/**
 * THE REAP RUNS FIRST, and this is the only scheduled owner of it.
 *
 * `main.ts` reaps at boot, which covers the crash-and-restart case. It does NOT
 * cover the one that happens without a restart: a store failure between the send
 * returning and the status write leaves the row `posting` on a healthy process,
 * where it stays until something is deployed — routinely longer than the 24 hours
 * in which a timeline read can still resolve it. Reaping here makes the sweep the
 * owner of its own input: the reap is what CREATES the ambiguous rows it then
 * tries to match, in the same run, half-hourly.
 *
 * BEST-EFFORT, deliberately. A reap that throws must not take the sweep with it —
 * rows that are already `ambiguous` are the ones with a live tweet possibly
 * attached, and they are not the reap's hostage.
 */
export async function runMilestoneReconcile(deps: ReconcileDeps = {}): Promise<MilestoneReconcileResult> {
  let reaped = 0;
  try {
    reaped = await reapStaleMilestonePosts({ store: deps.store, now: deps.now });
    if (reaped > 0) log.warn("[milestones] reaped in-flight posts before the sweep", { count: reaped });
  } catch (err) {
    log.error("[milestones] reap before the sweep failed", {
      error: errorMessage(err),
    });
  }
  const report = await reconcileAmbiguousPosts(deps);
  return { ...report, reaped };
}

/**
 * Concurrency 1: two sweeps reading the same timeline could hand the same tweet
 * to two different ambiguous rows, which is the one mistake this job exists to
 * prevent.
 */
export const milestoneReconcileJob = defineBackgroundJob<MilestoneReconcileBody, MilestoneReconcilePayload>({
  type: MILESTONE_RECONCILE_TYPE,
  concurrency: 1,
  work: async () => {
    const report = await runMilestoneReconcile();
    return {
      result: report,
      stats: { checked: report.checked, matched: report.matched, reaped: report.reaped },
    };
  },
});
