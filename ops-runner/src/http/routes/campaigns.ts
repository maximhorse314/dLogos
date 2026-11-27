import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { campaignActivateJob, CAMPAIGN_ACTIVATE_TYPE } from "../../queue/jobs/campaignActivate";
import { campaignPromoteJob } from "../../queue/jobs/campaignPromote";
import { getAirtableClient, getRecord } from "../../services/airtable";
import { hydrateCampaignVars } from "../../campaigns/hydrateCampaignVars";
import { resolveCampaignVote } from "../../campaigns/vote";
import { gatherPromotionReviewStats, formatPromotionReviewMessage } from "../../campaigns/promotionReviewStats";
import { config } from "../../config";
// From the dedicated modes module, not the job: the job's own module pulls in every
// integration SDK, and its tests mock it — the mode vocabulary must stay real.
import {
  CAMPAIGN_ACTIVATE_MODES,
  DEFAULT_CAMPAIGN_ACTIVATE_MODE,
  isCampaignActivateMode,
} from "../../queue/jobs/campaignActivateModes";
import { findActiveJob } from "../../services/jobs/backgroundJobs";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

const router = Router();

// Called directly by the Airtable "Activate" automation (x-api-key = WORKER_API_KEY).
// Enqueues the durable campaign-activate job, deduped on the Airtable record id so a
// double-click collapses into one run.
//
// `mode` (optional) selects how much of the pipeline runs — see CampaignActivateMode.
// Absent means "full", which is what every caller got before modes existed.
router.post("/campaigns/activate", async (req, res) => {
  const body = req.body as { recordId?: unknown; mode?: unknown } | undefined;
  const recordId = body?.recordId;
  if (typeof recordId !== "string" || !recordId) {
    res.status(400).json(errorResponse("Invalid activation payload: recordId (string) is required"));
    return;
  }

  // An unknown mode is REJECTED, never silently treated as "full": the Linear, Slack and
  // PostHog legs each create real, non-idempotent objects, so a typo'd flag quietly
  // running the whole pipeline would cost money and leave a duplicate project/channel/
  // dashboard behind. Absent is the only thing that means "default".
  const rawMode = body?.mode;
  if (rawMode !== undefined && rawMode !== null && rawMode !== "" && !isCampaignActivateMode(rawMode)) {
    res.status(400).json(
      errorResponse(
        `Invalid activation mode: ${JSON.stringify(rawMode)}`,
        `Unknown activation mode. Use one of ${CAMPAIGN_ACTIVATE_MODES.join(", ")}, or omit it for the default (${DEFAULT_CAMPAIGN_ACTIVATE_MODE}).`,
      ),
    );
    return;
  }
  const mode = isCampaignActivateMode(rawMode) ? rawMode : DEFAULT_CAMPAIGN_ACTIVATE_MODE;

  try {
    // The dedupe key is the record id alone, NOT recordId:mode — two pipelines must never
    // run against one record concurrently (a full run while a vote run is mid-flight would
    // race the same seeding writes). But that means a DIFFERENT mode submitted during an
    // active run would otherwise be swallowed and reported as a successful dedupe, which
    // is a silent no-op of an operation the caller actually asked for. Say so instead.
    // Only ACTIVE jobs match (queued|running), so a COMPLETED vote-only run never blocks
    // a later full run for the same record.
    const active = await findActiveJob(CAMPAIGN_ACTIVATE_TYPE, recordId);
    const activeMode = (active?.payload as { mode?: unknown } | undefined)?.mode ?? DEFAULT_CAMPAIGN_ACTIVATE_MODE;
    if (active && activeMode !== mode) {
      log.info("campaign activate: refused, a different mode is already active", {
        recordId,
        requestedMode: mode,
        activeMode,
        activeJobId: active.id,
      });
      res.status(409).json(
        errorResponse(
          `campaign-activate already ${active.status} for ${recordId} in mode ${String(activeMode)}`,
          `A "${String(activeMode)}" activation is already running for this record. Wait for it to finish, then trigger the "${mode}" one.`,
        ),
      );
      return;
    }

    const out = await campaignActivateJob.submit({ recordId, mode }, recordId);
    res.status(out.deduped ? 200 : 202).json(
      successResponse(
        { ...out, mode },
        out.deduped
          ? `Activation for ${recordId} was already queued or running in ${mode} mode.`
          : `Activation queued for ${recordId} in ${mode} mode.`,
      ),
    );
  } catch (err) {
    const message = errorMessage(err);
    log.error("campaign activate: submit failed", { recordId, mode, error: message });
    res.status(500).json(errorResponse(message, "Couldn't queue this activation — please try again."));
  }
});

// Called by the Airtable automation that fires when Campaign Tier becomes "Simple"
// (itself set by the Slack Approve button — see docs/features/campaign-ops/architecture.md
// "Tiers: Lite -> Simple"). Deduped on the record id like activation; no `mode` — a
// promotion is one fixed amount of work, not a scale.
router.post("/campaigns/promote", async (req, res) => {
  const body = req.body as { recordId?: unknown } | undefined;
  const recordId = body?.recordId;
  if (typeof recordId !== "string" || !recordId) {
    res.status(400).json(errorResponse("Invalid promotion payload: recordId (string) is required"));
    return;
  }

  try {
    const out = await campaignPromoteJob.submit({ recordId }, recordId);
    res.status(out.deduped ? 200 : 202).json(
      successResponse(
        out,
        out.deduped
          ? `Promotion for ${recordId} was already queued or running.`
          : `Promotion queued for ${recordId}.`,
      ),
    );
  } catch (err) {
    const message = errorMessage(err);
    log.error("campaign promote: submit failed", { recordId, error: message });
    res.status(500).json(errorResponse(message, "Couldn't queue this promotion — please try again."));
  }
});

// Called by the Airtable automation that fires when Lifecycle becomes "Promotion
// Pending" (see the Linear webhook, http/routes/linearWebhook.ts). Synchronous — not a
// background job — because the caller (the Airtable script) needs the actual stats text
// back in the same request to relay to Slack immediately; the work here is a couple of
// fast Supabase/Airtable reads, not an LLM call, so there's nothing worth queuing.
router.post("/campaigns/promotion-review", async (req, res) => {
  const body = req.body as { recordId?: unknown } | undefined;
  const recordId = body?.recordId;
  if (typeof recordId !== "string" || !recordId) {
    res.status(400).json(errorResponse("Invalid request: recordId (string) is required"));
    return;
  }

  try {
    const airtable = getAirtableClient();
    const record = await getRecord(airtable, { table: config.airtableCampaignsTable, recordId });
    const vars = await hydrateCampaignVars({ airtable }, record);
    // Idempotent find-or-create, same as campaignPromote.ts — the only way to get the
    // real podcastId/profileId back, since neither is persisted to Airtable.
    const vote = await resolveCampaignVote(vars);
    const stats = await gatherPromotionReviewStats(vote.podcastId, vote.guestProfileId, recordId);
    const message = formatPromotionReviewMessage(vars, stats);
    res.status(200).json(successResponse({ message }, "Promotion review stats gathered."));
  } catch (err) {
    const message = errorMessage(err);
    log.error("campaign promotion-review: failed", { recordId, error: message });
    res.status(500).json(errorResponse(message, "Couldn't gather promotion review stats — please try again."));
  }
});

export default router;
