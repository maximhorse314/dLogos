import { InMemoryQueue } from "./InMemoryQueue";
import { register } from "./registry";
import { log } from "../log";
import { errorMessage } from "../errorMessage";
import {
  enqueueJob,
  markRunning,
  markSucceeded,
  markFailed,
} from "../services/jobs/backgroundJobs";

// What a job's `work` returns. `error` present => recorded as failed (result still kept).
export interface JobOutcome {
  result?: unknown;
  stats?: unknown;
  error?: string;
}

export interface BackgroundJobDef<TBody extends object, TPayload extends { jobId: string }> {
  type: string;
  concurrency?: number;
  work: (payload: TPayload) => Promise<JobOutcome>;
  toPayload?: (body: TBody, jobId: string) => TPayload;
}

export interface BackgroundJobHandle<TBody extends object> {
  submit: (body: TBody, dedupeKey: string) => Promise<{ jobId: string; deduped: boolean }>;
}

export function defineBackgroundJob<
  TBody extends object,
  TPayload extends { jobId: string },
>(def: BackgroundJobDef<TBody, TPayload>): BackgroundJobHandle<TBody> {
  const toPayload =
    def.toPayload ?? ((body: TBody, jobId: string) => ({ jobId, ...body }) as unknown as TPayload);

  const queue = new InMemoryQueue<TPayload>({
    name: def.type,
    concurrency: def.concurrency,
    handler: async (payload) => {
      // EVERY path — including the status writes themselves (markRunning /
      // markSucceeded) — runs inside the try so a transient DB blip can never
      // strand the row in a non-terminal state ('queued' / 'running') where a
      // polling client would hang forever. markRunning used to sit outside it:
      // a throw there left the row 'queued' (and permanently occupying its dedup
      // slot) for the whole process lifetime, since the boot reaper only runs on
      // restart.
      try {
        await markRunning(payload.jobId);
        const outcome = await def.work(payload);
        if (outcome.error) {
          log.error("background job failed", { type: def.type, jobId: payload.jobId, error: outcome.error });
          await markFailed(payload.jobId, outcome.error, outcome.result);
        } else {
          await markSucceeded(payload.jobId, outcome.result, outcome.stats);
        }
      } catch (err) {
        const message = errorMessage(err);
        log.error("background job threw", { type: def.type, jobId: payload.jobId, error: message });
        try {
          await markFailed(payload.jobId, message);
        } catch (terminalErr) {
          // The terminal write itself failed (e.g. DB outage). Do NOT rethrow:
          // an unhandled rejection here is only silently logged by InMemoryQueue.
          // Swallow it so the handler resolves cleanly; the boot reaper is the
          // last-resort backstop that will fail this orphaned row on next start.
          log.error("background job: terminal markFailed failed; left for boot reaper", {
            type: def.type,
            jobId: payload.jobId,
            workError: message,
            terminalError: errorMessage(terminalErr),
          });
        }
      }
    },
  });

  register({ type: def.type, queue, dedupeKeyOf: (p) => p.jobId });

  return {
    async submit(body, dedupeKey) {
      const { job, deduped } = await enqueueJob(def.type, dedupeKey, body as Record<string, unknown>);
      if (!deduped) queue.enqueue(job.id, toPayload(body, job.id));
      return { jobId: job.id, deduped };
    },
  };
}
