// Promotes an existing Lite campaign to Simple: adds the Simple milestone's issues to
// the SAME Linear project (never a second project — see
// campaigns/linear/promoteLinearCampaignToSimple), creates the dedicated Slack channel
// and PostHog dashboard Lite never got, attaches them as project resources alongside a
// re-render of the overview with the "connect Slack channel" notice, re-seeds any
// section still missing (reporting to the new dedicated channel via the SAME builder
// Lite's #page-seeding notification uses — see campaigns/slack/seedingReport.ts), and
// writes Campaign Tier: Simple + Lifecycle back to Airtable.
//
// Triggered by an Airtable automation when Campaign Tier becomes "Simple" (itself set by
// the Slack Approve button, once that flow exists) — see
// docs/features/campaign-ops/architecture.md "Tiers: Lite -> Simple".

import { defineBackgroundJob } from "../defineBackgroundJob";
import { getAirtableClient, getRecord, updateRecord } from "../../services/airtable";
import { getLinearClient, enrichProject, createProjectResource } from "../../services/linear";
import { getSlackClient, listWorkspaceMemberIds } from "../../services/slack";
import { getPosthogClient, createSubscription } from "../../services/posthog";
import { promoteLinearCampaignToSimple, prependSlackConnectBanner } from "../../campaigns/linear";
import {
  buildSlackCampaignChannel,
  updateCampaignChannelCanvas,
  postCampaignPageUrls,
  postCampaignSeedingReport,
} from "../../campaigns/slack";
import { buildPostHogCampaignFromTemplate, buildPostHogDashboardUrl } from "../../campaigns/posthog";
import { POSTHOG_SLACK_BOT_USER_ID, POSTHOG_SLACK_INTEGRATION_ID } from "../../campaigns/posthog/ids";
import { hydrateCampaignVars } from "../../campaigns/hydrateCampaignVars";
import { resolveCampaignVote } from "../../campaigns/vote";
import { callService } from "@/lib/services/callService";
import { platformProfileId } from "@/services/seeding";
import { runCampaignSeeding, type CampaignSeedingReport } from "../../campaigns/seeding/runCampaignSeeding";
import { writeSeedingStatusToAirtable } from "../../campaigns/seeding/writeSeedingStatusToAirtable";
import { config } from "../../config";
import { log } from "../../log";

const SUBSCRIPTION_SUMMARY_PROMPT_GUIDE =
  "Focus on this campaign's nomination page performance: highlight changes in daily " +
  "pageviews and votes, flag any day with an unusual spike or drop, call out the top " +
  "acquisition sources by utm_source, and note the drop-off between visitors, voters, " +
  "and sharers in the conversion funnel.";

// Same reasoning as campaignActivate.ts's tomorrowAt8amPst: the subscription delivery
// worker runs hourly, not to-the-minute, so a today's-hour-already-elapsed start_date
// lands the first delivery tomorrow instead of today. Anchoring on tomorrow's slot
// sidesteps that entirely.
function tomorrowAt8amPst(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 16, 0, 0)).toISOString();
}

export const CAMPAIGN_PROMOTE_TYPE = "campaign-promote";

export interface CampaignPromoteBody {
  recordId: string;
}

interface CampaignPromotePayload extends CampaignPromoteBody {
  jobId: string;
}

/**
 * Exported so it can be unit-tested without the queue / background_jobs lifecycle —
 * mirrors runCampaignActivate's shape.
 *
 * Re-runs hydrateCampaignVars + resolveCampaignVote rather than reading stored page
 * URLs off Airtable: both are idempotent find-or-create operations (the same
 * nomination_signatures row, guest profile, and podcast resolve again — see
 * campaigns/vote/index.ts), and it's the only way to get CampaignVars' real
 * podcastPageUrl/guestPageUrl back, since those are never persisted to Airtable.
 */
export async function runCampaignPromote(
  recordId: string,
): Promise<{ recordId: string; fields: Record<string, unknown> }> {
  const airtable = getAirtableClient();
  const record = await getRecord(airtable, { table: config.airtableCampaignsTable, recordId });
  log.info("campaign promote: row fetched", { recordId: record.id });

  const projectUrl = record.fields["Linear Project URL"];
  if (typeof projectUrl !== "string" || !projectUrl) {
    throw new Error(`campaign promote: record ${recordId} has no "Linear Project URL" — was it ever activated?`);
  }
  // Written at Lite time (campaignActivate.ts) — read back rather than re-derived,
  // since Drive itself isn't recreated here.
  const driveUrlField = record.fields["Google Drive URL"];
  const driveFolderUrl = typeof driveUrlField === "string" ? driveUrlField : undefined;

  const vars = await hydrateCampaignVars({ airtable }, record);
  const vote = await resolveCampaignVote(vars);
  log.info("campaign promote: vote re-resolved", { recordId: record.id, ...vote });

  // Simple milestone's issues, on the SAME project — never a second one.
  const { project, issues } = await promoteLinearCampaignToSimple(getLinearClient(), projectUrl, vars);
  log.info("campaign promote: simple tier issues created", {
    recordId: record.id,
    projectId: project.id,
    issueCount: Object.keys(issues).length,
  });

  // Re-seed (gap-fill) in case anything's missing since Lite time, then report to the
  // NEW dedicated channel below via the exact same builder #page-seeding used — the
  // whole point of the seeding-notification destination refactor.
  const attributionId = (await callService(platformProfileId, undefined)).data;
  const seedingReport = await runCampaignSeeding({
    podcastId: vote.podcastId,
    xHandle: vote.guestXHandle ?? "",
    profileId: vote.guestProfileId,
    attributionId,
    isNewNomination: false,
    campaignFields: record.fields,
  });
  await writeSeedingStatusToAirtable(
    airtable,
    { nominationRecordId: record.id, guestRecordId: vars.guestRecordId, podcastRecordId: vars.podcastRecordId },
    seedingReport,
  );

  // Dedicated Slack channel — Lite never had one. Same builder/roster logic as the old
  // full-mode activation leg.
  const slack = getSlackClient();
  const memberIds = await listWorkspaceMemberIds(slack);
  const inviteUserIds = [...new Set([...memberIds, ...config.slackCampaignTeamIds, POSTHOG_SLACK_BOT_USER_ID])];
  const builtSlack = await buildSlackCampaignChannel(slack, vars, {
    inviteUserIds,
    usergroupId: config.slackCampaignUsergroupId ?? undefined,
    links: {
      Podcast: vars.podcastPageUrl,
      Nomination: vars.nominationPageUrl,
      Guest: vars.guestPageUrl,
      Airtable: vars.airtableRecordUrl,
      Linear: project.url,
      "Google Drive": driveFolderUrl,
      PostHog: undefined, // resolved below, filled into the canvas update
    },
  });
  const channelUrl = `https://slack.com/app_redirect?channel=${builtSlack.channel.id}`;
  await updateRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId,
    fields: { "Slack Channel URL": channelUrl },
  });
  log.info("campaign promote: slack channel created", { recordId: record.id, channelId: builtSlack.channel.id });

  // PostHog dashboard — also Lite-skipped work.
  const posthogBuilt = await buildPostHogCampaignFromTemplate(getPosthogClient(), vars);
  const dashboardUrl = buildPostHogDashboardUrl(posthogBuilt.dashboard.id);
  await updateRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId,
    fields: { "Posthog Dashboard URL": dashboardUrl },
  });
  log.info("campaign promote: posthog dashboard created", { recordId: record.id, dashboardId: posthogBuilt.dashboard.id });

  // Attach both as project Resources — Drive/nomination/podcast/guest were already
  // attached at Lite time.
  await createProjectResource(getLinearClient(), { projectId: project.id, url: channelUrl, label: "Campaign Slack Channel" });
  await createProjectResource(getLinearClient(), { projectId: project.id, url: dashboardUrl, label: "Campaign PostHog Dashboard" });

  // Re-render the overview with the ACTION REQUIRED banner — prepended to whatever Lite
  // time actually produced (re-fetched via promoteLinearCampaignToSimple's project
  // lookup), never regenerated, so the AI-authored sections can't drift.
  await enrichProject(getLinearClient(), project.id, {
    content: prependSlackConnectBanner(project.content ?? "", { name: builtSlack.channel.name, url: channelUrl }),
  });

  // Canvas final links, page-urls + seeding report messages, PostHog<->Slack
  // subscription — same shape as the old full-mode activation leg.
  await updateCampaignChannelCanvas(slack, builtSlack.canvas.canvasId, vars, {
    Linear: project.url,
    Podcast: vars.podcastPageUrl,
    Nomination: vars.nominationPageUrl,
    Guest: vars.guestPageUrl,
    Airtable: vars.airtableRecordUrl,
    "Google Drive": driveFolderUrl,
    PostHog: dashboardUrl,
  });
  await postCampaignPageUrls(slack, builtSlack.channel.id, vars);
  await postCampaignSeedingReport(slack, builtSlack.channel.id, vars, seedingReport);

  const subscription = await createSubscription(getPosthogClient(), {
    dashboardId: posthogBuilt.dashboard.id,
    insightIds: Object.values(posthogBuilt.insights).map((insight) => insight.id),
    title: vars.campaignName,
    slackChannelId: builtSlack.channel.id,
    slackChannelName: builtSlack.channel.name,
    integrationId: POSTHOG_SLACK_INTEGRATION_ID,
    frequency: "daily",
    startDate: tomorrowAt8amPst(),
    summaryEnabled: true,
    summaryPromptGuide: SUBSCRIPTION_SUMMARY_PROMPT_GUIDE,
  });
  log.info("campaign promote: posthog dashboard subscribed to slack channel", {
    recordId: record.id,
    subscriptionId: subscription.id,
  });

  await updateRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId,
    fields: { "Campaign Tier": "Simple" },
  });

  // Same allow-list Lifecycle logic as activation: "Live" only when every seeding
  // section that was attempted actually has data. Promotion is a single sequential
  // flow (not allSettled legs), so reaching this point already means every step above
  // succeeded — the only remaining question is seeding completeness.
  const seedingFullySucceeded =
    !seedingReport.disabled &&
    seedingReport.pages.every((p) => p.sections.every((s) => s.status === "seeded" || s.status === "already_seeded"));
  const lifecycle = seedingFullySucceeded ? "Live" : "Live with Issues";
  await updateRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId,
    fields: { Lifecycle: lifecycle },
  });
  log.info("campaign promote: lifecycle status written", { recordId: record.id, lifecycle });

  return { recordId: record.id, fields: record.fields };
}

export const campaignPromoteJob = defineBackgroundJob<CampaignPromoteBody, CampaignPromotePayload>({
  type: CAMPAIGN_PROMOTE_TYPE,
  concurrency: 2,
  work: async ({ recordId }) => {
    const result = await runCampaignPromote(recordId);
    return { result };
  },
});
