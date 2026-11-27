import { claimJob, completeJob, failJob } from "./queue";
import { HANDLERS } from "./handlers";
import { config } from "./config";
import { supabase } from "./supabase";
import { log } from "./log";

const once = process.argv.includes("--once");
let shuttingDown = false;
process.on("SIGTERM", () => { shuttingDown = true; });
process.on("SIGINT", () => { shuttingDown = true; });

async function tick(): Promise<boolean> {
  const job = await claimJob(Object.keys(HANDLERS));
  if (!job) return false;
  log.info("claimed", { id: job.id, type: job.job_type, episode: job.episode_id });
  try {
    await HANDLERS[job.job_type](job);
    await completeJob(job.id);
    log.info("done", { id: job.id, type: job.job_type });
  } catch (err) {
    await failJob(job, err);
  }
  return true;
}

const STUCK_JOB_MINUTES = 30;

/** Requeue THIS worker's job types stranded in 'running' (ops-runner reaps its
 * own) — without this, the partial unique index blocks re-enqueue forever. */
async function reapStuckJobs(): Promise<void> {
  const cutoff = new Date(Date.now() - STUCK_JOB_MINUTES * 60_000).toISOString();
  const { data, error } = await supabase
    .from("episode_jobs")
    .update({ status: "queued", started_at: null })
    .eq("status", "running")
    .in("job_type", Object.keys(HANDLERS))
    .lt("started_at", cutoff)
    .select("id");
  if (error) log.error("reaper failed", { error });
  else if (data && data.length > 0) log.warn("requeued stuck jobs", { count: data.length });
}

async function main() {
  log.info("episode worker up", { poll: config.pollIntervalMs, types: Object.keys(HANDLERS) });
  await reapStuckJobs();
  do {
    const worked = await tick();
    if (once && !worked) break;
    if (!worked) await new Promise((r) => setTimeout(r, config.pollIntervalMs));
  } while (!shuttingDown);
  log.info("worker exiting");
}

void main();
