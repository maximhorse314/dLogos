// Inbound Linear webhook — the only ops-runner route Linear itself calls, so it's
// mounted UNAUTHENTICATED in server.ts (Linear never sends x-api-key) and verifies its
// own caller via HMAC signature instead (services/linear/webhookVerify.ts).
//
// Scope: detects a Lite-tier campaign's "Tier 1 - Lite Campaign" milestone completing and
// flips Airtable Lifecycle to "Promotion Pending". Nothing else — the admin
// approve/reject flow and the actual promotion are separate, Airtable-automation-driven
// steps (see docs/features/campaign-ops/architecture.md "Tiers: Lite → Simple").

import { Router } from "express";
import { getLinearClient, getProjectMilestoneById } from "../../services/linear";
import { getAirtableClient, findRecords, updateRecord } from "../../services/airtable";
import { isLinearWebhookConfigured, parseLinearWebhookPayload, type LinearWebhookPayload } from "../../services/linear/webhookVerify";
import { TIERS } from "../../campaigns/linear/tiers";
import { config } from "../../config";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

const router = Router();

/** Airtable formula string literals escape `"` as `\"` — the only character in a URL
 *  that would otherwise break out of the formula's string literal. */
function escapeFormulaString(value: string): string {
  return value.replace(/"/g, '\\"');
}

/**
 * Looks up the NOMINATIONS row for a completed Lite milestone's project and, if it's
 * still an active Lite campaign (not already promoted or rejected), flips Lifecycle to
 * "Promotion Pending". Best-effort and idempotent by construction: re-delivery of the
 * same webhook event (Linear retries on non-2xx) or an unrelated later edit to an
 * already-completed milestone's issue both re-run this and land on the same no-op guards.
 */
export async function handleLiteMilestoneCompletion(payload: LinearWebhookPayload): Promise<void> {
  if (payload.type !== "Issue" || payload.action !== "update") return;
  if (!payload.data.completedAt) return; // this issue itself isn't complete
  const milestoneId = payload.data.projectMilestoneId;
  if (!milestoneId) return; // issue isn't in any milestone

  const milestone = await getProjectMilestoneById(getLinearClient(), milestoneId);
  if (milestone.status !== "done") return; // milestone has other incomplete issues
  if (milestone.name !== TIERS.lite.milestoneName) return; // not the Lite milestone
  if (!milestone.project) return;
  // Defensive: only our own campaign projects are named this way (see
  // campaigns/linear/index.ts's buildLinearCampaignFromTemplate) — a same-named
  // milestone on an unrelated Growth-team project should never reach this far, but
  // narrowing by name too costs nothing.
  if (!milestone.project.name.startsWith("LITE CAMPAIGN:")) return;

  const airtable = getAirtableClient();
  const formula = `{Linear Project URL} = "${escapeFormulaString(milestone.project.url)}"`;
  const records = await findRecords(airtable, {
    table: config.airtableCampaignsTable,
    filterByFormula: formula,
    maxRecords: 1,
  });
  const record = records[0];
  if (!record) {
    log.error("linear webhook: no NOMINATIONS row found for completed Lite milestone's project", {
      projectUrl: milestone.project.url,
      milestoneId,
    });
    return;
  }

  // Only act on a still-Lite, not-yet-flagged campaign — a re-delivered or unrelated
  // later event must never flip an already-promoted or already-rejected row back to
  // "Promotion Pending".
  if (record.fields["Campaign Tier"] !== "Lite") return;
  if (record.fields["Lifecycle"] === "Promotion Pending") return;

  await updateRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId: record.id,
    fields: { Lifecycle: "Promotion Pending" },
  });
  log.info("linear webhook: lite milestone completed, marked Promotion Pending", {
    recordId: record.id,
    projectUrl: milestone.project.url,
  });
}

router.post("/webhooks/linear", async (req, res) => {
  if (!isLinearWebhookConfigured()) {
    res.status(503).json({ success: false, error: "Linear webhook not configured" });
    return;
  }

  const signature = req.header("linear-signature");
  const timestamp = req.header("linear-timestamp");
  if (!signature || !req.rawBody) {
    res.status(400).json({ success: false, error: "missing signature or body" });
    return;
  }

  let payload: LinearWebhookPayload;
  try {
    payload = parseLinearWebhookPayload(req.rawBody, signature, timestamp);
  } catch (err) {
    log.error("linear webhook: signature verification failed", {
      error: errorMessage(err),
    });
    res.status(401).json({ success: false, error: "invalid signature" });
    return;
  }

  // Acknowledge immediately once verified — Linear retries on a non-2xx response, and a
  // downstream hiccup (Airtable/Linear API blip) below must not cause redelivery storms
  // for an event Linear already successfully delivered.
  res.status(200).json({ success: true });

  try {
    await handleLiteMilestoneCompletion(payload);
  } catch (err) {
    log.error("linear webhook: handling failed", {
      error: errorMessage(err),
    });
  }
});

export default router;
