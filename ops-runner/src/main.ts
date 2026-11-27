import "./appEnv";
import { config } from "./config";
import { startServer } from "./http/server";
import { reapOrphanedJobs } from "./services/jobs/backgroundJobs";
import { reapStaleMilestonePosts } from "./services/milestones/reconcile";
import { log } from "./log";
import { callService } from "@/lib/services/callService";
import { websubActive } from "@/schemas/podcast-index";
import { listWebsubSubscriptions } from "@/services/podcastIndex";
import { createSettingsReader } from "./podcastIndex/settings";
import { beat } from "./podcastIndex/heartbeat";
import { startIndexProcess } from "./podcastIndex/process";
import { realCheckerDeps, startFeedChecker } from "./podcastIndex/feeds/checker";
import { renewWebsubLeases } from "./podcastIndex/feeds/websub";
import { startJobRunner } from "./podcastIndex/jobs/runner";
import { createJobRepo } from "./podcastIndex/jobs/repo";
import { createTranscriptHandler } from "./podcastIndex/jobs/transcriptJob";
import { createSpeakersHandler } from "./podcastIndex/jobs/speakersJob";
import { INDEX_JOB_TYPES, STUCK_JOB_MINUTES, realTranscriptDeps } from "./podcastIndex/jobs/wiring";
import { realIdentifyDeps, realSpeakersDeps } from "./podcastIndex/speakers/wiring";
import { startIdentifyLoop } from "./podcastIndex/speakers/identifyLoop";
import { errorMessage } from "./errorMessage";

async function main(): Promise<void> {
  // The podcast index process (its own PM2 app): feed checker, heartbeat and
  // WebSub renewal. It serves no HTTP and must not run the HTTP app's reapers.
  if (config.runMode === "poll") {
    const getSettings = createSettingsReader();
    const proc = startIndexProcess({
      getSettings,
      startChecker: () => startFeedChecker(realCheckerDeps(), getSettings),
      startJobs: () =>
        startJobRunner({
          repo: createJobRepo(),
          handlers: [createTranscriptHandler(realTranscriptDeps(getSettings)), createSpeakersHandler(realSpeakersDeps(getSettings))],
          getSettings,
        }),
      reapJobs: () => createJobRepo().reapStuck(INDEX_JOB_TYPES, STUCK_JOB_MINUTES),
      startIdentify: () => startIdentifyLoop(realIdentifyDeps(getSettings)),
      beat: () => beat(),
      renewWebsub: async () => {
        const s = await getSettings();
        if (!websubActive(s) || !config.opsRunnerPublicUrl || !config.websubMasterSecret) return;
        const sent = await renewWebsubLeases({
          rows: async () => (await callService(listWebsubSubscriptions, undefined)).data,
          fetchImpl: fetch,
          publicUrl: config.opsRunnerPublicUrl,
          masterSecret: config.websubMasterSecret,
        });
        if (sent) log.info("podcast-index: websub subscriptions sent", { sent });
      },
    });
    const shutdown = () => {
      void proc.stop().then(() => process.exit(0));
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
    return;
  }
  if (config.runMode !== "http") {
    log.warn("unknown RUN_MODE, falling back to http", { runMode: config.runMode });
  }
  if (!config.workerApiKey) {
    throw new Error("WORKER_API_KEY is required to start the HTTP server");
  }

  // Boot-time reaper: the in-memory queue starts empty, so any job left 'queued'
  // or 'running' by a prior crash/redeploy is an orphan that can never finish and
  // permanently blocks dedup for that (type, dedupe_key). Fail them before we
  // accept traffic so re-submits create fresh jobs and any still-polling client
  // gets a real failure instead of a 15-minute timeout. Best-effort: a reaper
  // error must not stop the server from coming up.
  try {
    const reaped = await reapOrphanedJobs();
    if (reaped > 0) log.warn("reaped orphaned background jobs on boot", { count: reaped });
    else log.info("no orphaned background jobs to reap", {});
  } catch (err) {
    log.error("orphaned-job reaper failed on boot", {
      message: errorMessage(err),
    });
  }

  // The same problem one layer down: a milestone_posts row left 'posting' by that
  // crash is a send whose outcome nobody learned. It becomes 'ambiguous', never
  // 'failed' — 'failed' invites a retry, and the post may already be live on X.
  // Its own try block so a failure here cannot mask the one above, or block boot.
  try {
    const stale = await reapStaleMilestonePosts();
    if (stale > 0) log.warn("reaped in-flight milestone posts on boot", { count: stale });
  } catch (err) {
    log.error("milestone-post reaper failed on boot", {
      message: errorMessage(err),
    });
  }

  startServer(config.port);
}

void main();
