/**
 * One-off, real-Attio-workspace smoke test for buildAttioCampaignLists —
 * creates one campaign's real People + Orgs lists with their full
 * entry-attribute schema (Status / Stage + pipeline stages, Owner, Estimated
 * contract value, Projected close date, Close confidence), then re-runs to
 * confirm list idempotency.
 *
 * Run:
 *   ATTIO_API_KEY=... bun run src/scripts/smoke-test-attio-campaign.ts
 */
import { getAttioClient } from "../services/attio";
import { buildAttioCampaignLists } from "../campaigns/attio";
import type { CampaignVars } from "../campaigns/types";

const FIXTURE_VARS: CampaignVars = {
  campaignName: "[TEST — safe to delete] Ops Runner Campaign Smoke Test",
  guestName: "Smoke Test",
  hostPodcastName: "Ops Runner",
  podcastSlug: "ops-runner-smoke-test",
  guestSlug: "smoke-test",
};

async function main() {
  const deps = getAttioClient();

  const first = await buildAttioCampaignLists(deps, FIXTURE_VARS);
  console.log("First run:", first);

  const second = await buildAttioCampaignLists(deps, FIXTURE_VARS);
  console.log("Second run (should be identical ids, no new attributes):", second);

  if (first.peopleList.id !== second.peopleList.id || first.orgsList.id !== second.orgsList.id) {
    throw new Error("NOT idempotent — second run created different lists");
  }
  console.log("\nList idempotency confirmed.");

  console.log("\nDelete the test lists in Attio when done reviewing.");
}

main().catch((err) => {
  console.error("smoke test failed:", err);
  process.exit(1);
});
