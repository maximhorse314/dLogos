/**
 * One-off, real-Drive smoke test for the campaign folder-tree builder — creates one
 * real "<name>" folder directly under the Shared Drive root, plus its 7 fixed
 * subfolders. Isolated from Airtable/Linear/Slack/PostHog (fixture CampaignVars, no
 * DB/API reads) so the Drive leg can be verified on its own. Safe to re-run:
 * ensureFolderPath and the subfolder lookups are idempotent, so a second run creates
 * nothing new.
 *
 * Run:
 *   GOOGLE_SERVICE_ACCOUNT_KEY=... GOOGLE_SHARED_DRIVE_ID=... \
 *     npx tsx src/scripts/smoke-test-google-drive-campaign.ts
 */
import { getDriveDeps } from "../services/googleDrive";
import { buildDriveCampaignFolders } from "../campaigns/googleDrive";
import type { CampaignVars } from "../campaigns/types";

const FIXTURE_VARS: CampaignVars = {
  campaignName: "SMOKE TEST x Ops Runner",
  guestName: "Smoke Test",
  hostPodcastName: "Ops Runner",
};

async function main() {
  const deps = getDriveDeps();
  const out = await buildDriveCampaignFolders(deps, FIXTURE_VARS);
  console.log("Campaign folder:", out.campaignFolderUrl);
  console.log("Subfolders:", Object.fromEntries(Object.entries(out.subfolders).map(([k, v]) => [k, v.id])));
}

main().catch((err) => {
  console.error("smoke test failed:", err);
  process.exit(1);
});
