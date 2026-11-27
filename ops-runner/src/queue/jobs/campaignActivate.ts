import { defineBackgroundJob } from "../defineBackgroundJob";
import { getAirtableClient, getRecord, updateRecord } from "../../services/airtable";
import type { AirtableDeps } from "../../services/airtable";
import { getLinearClient, createProjectResource } from "../../services/linear";
import { getSlackClient } from "../../services/slack";
import { getDriveDeps } from "../../services/googleDrive";
import { buildLinearCampaignFromTemplate, generateLiteOverviewContent } from "../../campaigns/linear";
import { postSeedingChannelNotification, SEEDING_MENTION_USER_IDS } from "../../campaigns/slack";
import { buildDriveCampaignFolders } from "../../campaigns/googleDrive";
import { hydrateCampaignVars } from "../../campaigns/hydrateCampaignVars";
import type { CampaignVars } from "../../campaigns/types";
import { resolveCampaignVote } from "../../campaigns/vote";
import { callService } from "@/lib/services/callService";
import { platformProfileId } from "@/services/seeding";
import { runCampaignSeeding, type CampaignSeedingReport } from "../../campaigns/seeding/runCampaignSeeding";
import { writeSeedingStatusToAirtable, writeGuestPageUrlToAirtable, writeNominationVoteFactsToAirtable } from "../../campaigns/seeding/writeSeedingStatusToAirtable";
import { DEFAULT_CAMPAIGN_ACTIVATE_MODE, type CampaignActivateMode } from "./campaignActivateModes";
import { config } from "../../config";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

export const CAMPAIGN_ACTIVATE_TYPE = "campaign-activate";

export interface CampaignActivateBody {
  recordId: string;
  /** Absent means "full" — the behaviour every caller had before modes existed. */
  mode?: CampaignActivateMode;
}

interface CampaignActivatePayload extends CampaignActivateBody {
  jobId: string;
}

/**
 * Start the two "full mode only" integration legs (Linear + Drive) and settle them as a
 * tuple. Every campaign starts Lite — the Slack channel, PostHog dashboard, and the
 * Simple milestone's issues are promotion-time work (not built yet; see
 * docs/features/campaign-ops/architecture.md).
 *
 * Extracted from runCampaignActivate purely so the mode gate is one conditional instead
 * of two — the bodies are unchanged. Returning `undefined` from the caller instead of a
 * tuple of skipped results is what lets the final steps below narrow to real values: a
 * skipped leg has no `PromiseSettledResult` at all, so it can never be mistaken for a
 * failed one.
 *
 * Each leg is wrapped in its own async IIFE. getLinearClient/getDriveDeps both fail
 * closed by THROWING SYNCHRONOUSLY when unconfigured — without the wrapper, a throw
 * from Drive would abort this function before the `const linearPromise = ...` line even
 * ran. Wrapping each in `(async () => {...})()` converts that synchronous throw into a
 * rejection scoped to just that one promise, so a config gap in one integration can't
 * silently prevent the other from being attempted.
 *
 * allSettled, NOT all: each leg already writes its own side effects (real Linear
 * project, Drive folder tree) and its own Airtable field back INSIDE its own IIFE —
 * those must always be allowed to finish. Promise.all would settle (and the caller
 * would move on / throw) the instant the FIRST leg rejects, while the other leg's
 * promise keeps running unobserved in the background — see the campaignActivate.ts git
 * history (2026-07-23) for the live incident this pattern was built to avoid.
 */
function startCampaignIntegrationLegs(ctx: {
  airtable: AirtableDeps;
  recordId: string;
  vars: CampaignVars;
  podcastId: string;
  profileId: string;
  campaignFields: Record<string, unknown>;
}) {
  const { airtable, recordId, vars, podcastId, profileId, campaignFields } = ctx;

  const linearPromise = (async () => {
    // getLinearClient() first (fail closed synchronously, caught by this IIFE) so an
    // unconfigured Linear never spends an LLM call generating an overview nobody can use.
    const linear = getLinearClient();
    const overview = await generateLiteOverviewContent({ podcastId, profileId, campaignFields });
    const { project } = await buildLinearCampaignFromTemplate(linear, vars, overview);
    await updateRecord(airtable, {
      table: config.airtableCampaignsTable,
      recordId,
      fields: { "Linear Project URL": project.url },
    });
    log.info("campaign activate: linear lite campaign created", { recordId, projectUrl: project.url });
    return project;
  })();

  const drivePromise = (async () => {
    const drive = await buildDriveCampaignFolders(getDriveDeps(), vars);
    await updateRecord(airtable, {
      table: config.airtableCampaignsTable,
      recordId,
      fields: { "Google Drive URL": drive.campaignFolderUrl },
    });
    log.info("campaign activate: drive folders created", {
      recordId,
      campaignFolderId: drive.campaignFolderId,
    });
    return drive;
  })();

  return Promise.allSettled([linearPromise, drivePromise]);
}

/**
 * Fetch the campaign row from Airtable, resolve the vote (Supabase podcast + guest
 * profile + nomination_signatures row signed as @dlogosxyz — see campaigns/vote), then
 * build the Lite-tier Linear campaign (project with both milestones, but only the Lite
 * milestone's issues — see campaigns/linear/tiers.ts), the Google Drive folder tree, and
 * the AI content-seeding leg (campaigns/seeding — fills in whatever the
 * podcast/nomination/speaker pages are still missing) IN PARALLEL — they each only
 * depend on the hydrated CampaignVars / resolved vote, not on each other.
 *
 * Every campaign starts Lite. There is no "start as Simple" path — Simple is reached
 * only by promoting an existing Lite campaign (Linear milestone completes → Airtable
 * Lifecycle "Promotion Pending" → admin approves in Slack), which is a separate,
 * not-yet-built job that adds the Simple milestone's issues, the dedicated Slack
 * channel, and the PostHog dashboard to this SAME project. Nothing here creates a
 * second project.
 *
 * Linear and Drive each write their own URL back onto the row as soon as they're done
 * ("Linear Project URL" / "Google Drive URL"), and once both succeed the Drive folder is
 * attached to the Linear project as a Resource. The seeding leg's own per-page result is
 * mirrored onto NOMINATIONS/PODCASTS/CONTACTS' "Page Seeded" checkboxes
 * (writeSeedingStatusToAirtable.ts), independent of the Linear/Drive legs, and — in every
 * mode that runs it — reported to the shared `#page-seeding` channel
 * (postSeedingChannelNotification). Attio (campaign lists + catalyst push,
 * campaigns/attio) is intentionally NOT wired into this activation — the module + its
 * standalone POST /attio/catalysts route still exist for potential future/manual use,
 * but nothing here calls them. See docs/tech-debt.md.
 *
 * The vote resolution is a HARD GATE, run before any of those legs: if dLogos can't
 * resolve the podcast or the guest, or can't create the vote, the whole activation fails
 * (no Linear/Drive for a campaign that doesn't correspond to a real dLogos nomination).
 * No Airtable status write on failure yet — logged only (visible via pm2, see
 * defineBackgroundJob) — a status field is future work.
 *
 * `mode` decides how much of the above runs (CampaignActivateMode):
 *   - "vote" returns right after that hard gate. It needs no extra code because
 *     resolveCampaignVote ALREADY creates the guest profile when it's missing (Apify
 *     by handle when CONTACTS has one, else the web-search-and-create job).
 *   - "vote-and-seed" adds the seeding leg, its Airtable checkboxes, and the shared
 *     #page-seeding notification — everything that is a statement about page content.
 *   - "full" (the default, and what every caller got before modes existed) adds the
 *     Linear + Drive legs, the Drive-as-resource attach, and Lifecycle.
 * Lifecycle is deliberately full-only: it's computed from "did every leg settle", so
 * in vote-and-seed — where Linear/Drive never ran — it would write "Live" for a campaign
 * with no project or folder. Writing nothing beats writing a wrong "Live". A full-mode
 * Lite activation DOES reach Live/Live with Issues — Lifecycle is not reserved for a
 * Simple-tier campaign.
 *
 * NOTE for anyone triaging a run: a failed SECTION never rejects the seeding leg (each
 * section is best-effort), so a job can report `succeeded` while a page is 0/5. The
 * per-section reason lives in the Slack thread reply on the #page-seeding notification,
 * not the job status.
 *
 * Exported so it can be unit-tested without the queue / background_jobs lifecycle.
 */
export async function runCampaignActivate(
  recordId: string,
  mode: CampaignActivateMode = DEFAULT_CAMPAIGN_ACTIVATE_MODE
): Promise<{ recordId: string; mode: CampaignActivateMode; fields: Record<string, unknown> }> {
  const airtable = getAirtableClient();
  const record = await getRecord(airtable, {
    table: config.airtableCampaignsTable,
    recordId,
  });
  log.info("campaign activate: row fetched", { recordId: record.id, fields: record.fields });

  const vars = await hydrateCampaignVars({ airtable }, record);

  const vote = await resolveCampaignVote(vars);
  log.info("campaign activate: vote resolved", { recordId: record.id, mode, ...vote });

  // A vote fact, so it's written in EVERY mode and before the mode branch below: the
  // guest profile exists and lives at that URL the moment the vote resolves. Used to
  // ride along in the seeding leg's CONTACTS write, which meant a vote-only run (and
  // any admin-management-disabled environment) never got it.
  await writeGuestPageUrlToAirtable(airtable, {
    guestRecordId: vars.guestRecordId,
    guestPageUrl: vars.guestPageUrl,
  });

  // Same vote-fact reasoning: the real nomination page URL and the starting "Lite" tier
  // are both true the instant the vote resolves — write them before the mode branch so a
  // vote-only run gets them too. See writeNominationVoteFactsToAirtable.
  await writeNominationVoteFactsToAirtable(airtable, {
    nominationRecordId: record.id,
    nominationPageUrl: vars.nominationPageUrl,
  });

  if (mode === "vote") {
    log.info("campaign activate: vote-only mode, stopping after the vote", { recordId: record.id });
    return { recordId: record.id, mode, fields: record.fields };
  }

  // AI content seeding (t12): fills in whatever the podcast/nomination/speaker
  // pages are still missing — direct DB write, no admin-review queue. Runs off
  // vote's resolved podcast_id/guest — independent of Linear/Drive, so it starts
  // alongside them. Keyed on the nominee's profile id, so an X-less guest (no X
  // handle at all) seeds all three pages the same as a handled one — see
  // runCampaignSeeding.ts. Kept as its OWN promise rather than sharing the
  // integration batch, because vote-and-seed runs this leg and not the other.
  const seedingPromise = (async (): Promise<CampaignSeedingReport> => {
    const attributionId = (await callService(platformProfileId, undefined)).data;
    const report = await runCampaignSeeding({
      podcastId: vote.podcastId,
      xHandle: vote.guestXHandle ?? "",
      profileId: vote.guestProfileId,
      attributionId,
      isNewNomination: vote.isNewSignature,
      // Researched context straight off the Airtable row (why-now hook, angles,
      // news + public-demand evidence). Without it the model had only a name and
      // a podcast to work from, and invented a plausible-but-wrong rationale.
      campaignFields: record.fields,
    });
    log.info("campaign activate: seeding leg finished", {
      recordId: record.id,
      disabled: report.disabled,
      pages: report.pages.map((p) => ({
        page: p.page,
        seeded: p.sections.filter((s) => s.status === "seeded").length,
        // Generated fine but wrote nothing — logged separately so the count can't
        // be read as "seeded" (this line is the first place anyone triages a run).
        noContent: p.sections.filter((s) => s.status === "no_content").length,
        failed: p.sections.filter((s) => s.status === "failed").length,
        alreadySeeded: p.sections.filter((s) => s.status === "already_seeded").length,
      })),
    });
    return report;
  })();

  const integrationsPromise =
    mode === "full"
      ? startCampaignIntegrationLegs({
          airtable,
          recordId: record.id,
          vars,
          podcastId: vote.podcastId,
          profileId: vote.guestProfileId,
          campaignFields: record.fields,
        })
      : undefined;

  // allSettled, NOT all — see startCampaignIntegrationLegs. Seeding settles on its own
  // because it is the one leg that also runs in vote-and-seed; both were started before
  // either await, so they still run concurrently.
  const [seedingResult] = await Promise.allSettled([seedingPromise]);
  const integrations = await integrationsPromise;

  // Only the legs that actually ran. In vote-and-seed the other two never started, so
  // they must not count as failures (or the Lifecycle/throw logic below would treat a
  // deliberately-skipped leg as a broken one).
  const legs: { name: string; result: PromiseSettledResult<unknown> }[] = integrations
    ? [
        { name: "linear", result: integrations[0] },
        { name: "drive", result: integrations[1] },
        { name: "seeding", result: seedingResult },
      ]
    : [{ name: "seeding", result: seedingResult }];
  const failed = legs.filter((leg) => leg.result.status === "rejected");
  for (const { name, result } of failed) {
    const message =
      result.status === "rejected"
        ? result.reason instanceof Error
          ? result.reason.message
          : String(result.reason)
        : "";
    log.error(`campaign activate: ${name} leg failed`, { recordId: record.id, error: message });
  }

  // A rejected seeding leg still gets a report (all sections implicitly "not done")
  // rather than throwing away the ability to decide anything about it — used both by
  // the Airtable checkbox write below and the Lifecycle computation further down.
  const seedingReport: CampaignSeedingReport =
    seedingResult.status === "fulfilled"
      ? seedingResult.value
      : {
          disabled: false,
          pages: (["podcast", "nomination", "speaker"] as const).map((page) => ({
            page,
            sections: [{ sectionId: "unknown", status: "failed", error: "seeding leg crashed before producing a report" }],
          })),
        };

  // Mirror each page's status onto its own Airtable row (NOMINATIONS/PODCASTS/CONTACTS
  // "Page Seeded" checkboxes — see writeSeedingStatusToAirtable.ts). Independent of
  // Linear/Drive (these are plain Airtable field writes) and best-effort internally, so
  // it can run alongside the integrations block rather than being nested inside it. Runs
  // in vote-and-seed too: these are statements about page content, not about Linear/Drive.
  await writeSeedingStatusToAirtable(
    airtable,
    {
      nominationRecordId: record.id,
      guestRecordId: vars.guestRecordId,
      podcastRecordId: vars.podcastRecordId,
    },
    seedingReport,
  );

  // Attach the campaign's Drive folder as a Linear project Resource. Only needs
  // Linear + Drive, both from the full-mode-only integrations block.
  if (integrations) {
    const [linearResult, driveResult] = integrations;
    if (linearResult.status === "fulfilled" && driveResult.status === "fulfilled") {
      try {
        await createProjectResource(getLinearClient(), {
          projectId: linearResult.value.id,
          url: driveResult.value.campaignFolderUrl,
          label: "Campaign Drive Folder",
        });
        log.info("campaign activate: drive folder attached as linear project resource", {
          recordId: record.id,
          projectId: linearResult.value.id,
        });
      } catch (err) {
        // Best-effort — a resource-link hiccup shouldn't fail an activation whose
        // Linear project and Drive folder both already exist for real.
        log.error("campaign activate: failed to attach drive resource to linear project", {
          recordId: record.id,
          error: errorMessage(err),
        });
      }
    }
  }

  // Mirror the status into the shared #page-seeding channel, @-mentioning whoever
  // triages seeding, with the per-section breakdown in a thread reply. There is no
  // per-campaign Slack channel at Lite time (that only exists after promotion), so
  // `campaignChannelUrl` is always undefined here — postSeedingChannelNotification
  // simply omits that link rather than rendering a dead one. Best-effort: a
  // notification problem must not fail an activation whose vote and seeding both
  // really happened. Skipped entirely when no seeding channel is configured.
  if (config.slackSeedingChannelId) {
    try {
      await postSeedingChannelNotification(getSlackClient(), {
        channelId: config.slackSeedingChannelId,
        vars,
        report: seedingReport,
        campaignChannelUrl: undefined,
        // Config wins when set (including an explicit empty list = mention nobody);
        // otherwise the live-verified default roster in campaigns/slack/ids.ts.
        mentionUserIds: config.slackSeedingMentionUserIds ?? SEEDING_MENTION_USER_IDS,
      });
      log.info("campaign activate: seeding notification posted to shared seeding channel", {
        recordId: record.id,
        seedingChannelId: config.slackSeedingChannelId,
      });
    } catch (err) {
      log.error("campaign activate: shared seeding-channel notification failed", {
        recordId: record.id,
        seedingChannelId: config.slackSeedingChannelId,
        error: errorMessage(err),
      });
    }
  }

  // Lifecycle status write-back: "Live" only when NOTHING failed anywhere — every leg
  // settled (not rejected) AND every seeding section that was attempted actually
  // succeeded (a partial seed, e.g. 3/5 sections, is still "Issues" even though the
  // seeding LEG itself didn't reject). The vote is a hard gate run before any of this,
  // so reaching this point already means it succeeded — there's no third "failed"
  // state to write here, only Live vs Live with Issues. Best-effort — a hiccup writing
  // this field must never fail an otherwise-successful activation. Allow-list, not
  // `!== "failed"`: a section that generated nothing (`no_content`) leaves the page
  // empty just as surely as one that errored, so it must not write "Live".
  //
  // FULL MODE ONLY: "Live" claims the campaign has a Linear project and a Drive folder.
  // In vote-and-seed neither leg ran, so the honest value is no value — writing nothing
  // beats writing a "Live" that isn't true. This applies the same way whether the
  // campaign is (as every campaign starts) Lite or has been promoted to Simple.
  if (mode === "full") {
    const seedingFullySucceeded =
      !seedingReport.disabled &&
      seedingReport.pages.every((p) =>
        p.sections.every((s) => s.status === "seeded" || s.status === "already_seeded"),
      );
    const lifecycle = failed.length === 0 && seedingFullySucceeded ? "Live" : "Live with Issues";
    try {
      await updateRecord(airtable, {
        table: config.airtableCampaignsTable,
        recordId: record.id,
        fields: { Lifecycle: lifecycle },
      });
      log.info("campaign activate: lifecycle status written", { recordId: record.id, lifecycle });
    } catch (err) {
      log.error("campaign activate: lifecycle status write failed", {
        recordId: record.id,
        lifecycle,
        error: errorMessage(err),
      });
    }
  }

  if (failed.length > 0) {
    const detail = failed
      .map(({ name, result }) => `${name}: ${result.status === "rejected" ? (errorMessage(result.reason)) : ""}`)
      .join("; ");
    throw new Error(`campaign activate: ${failed.length} leg(s) failed: ${detail}`);
  }

  return { recordId: record.id, mode, fields: record.fields };
}

export const campaignActivateJob = defineBackgroundJob<CampaignActivateBody, CampaignActivatePayload>({
  type: CAMPAIGN_ACTIVATE_TYPE,
  concurrency: 2,
  // `mode` is echoed into the job's stored result (and is already on its stored
  // payload), so background_jobs records which amount of work a given run did —
  // otherwise a vote-only run and a full run are indistinguishable after the fact.
  work: async ({ recordId, mode }) => {
    const result = await runCampaignActivate(recordId, mode ?? DEFAULT_CAMPAIGN_ACTIVATE_MODE);
    return { result };
  },
});
