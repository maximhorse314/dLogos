// Generates the situational content for the Lite project overview — "why this
// campaign" / "lite campaign goal" (always) plus editorial guardrails / debate spine /
// proof threshold (only when the campaign's own researched context calls for them).
// Isolated from campaigns/linear/index.ts so the Linear-API-calling code stays pure/
// deterministic and independently testable: this module owns the only DB/LLM calls,
// buildLinearCampaignFromTemplate just renders whatever content it's given (or none).
//
// Best-effort by design, same as a seeding section: a generation hiccup must not fail
// Linear project creation — the overview simply falls back to its deterministic-only
// sections (see campaigns/linear/template.ts).

import { promptRegistry } from "@/constants/ai_prompt_registry";
import type { CampaignLiteOverview } from "@/schemas/seeding";
import { generateStructured } from "../../services/structured";
import { runDebugGenerate } from "../../services/structured/debugGenerate";
import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { hydrateVariables } from "../seeding/hydrateVariables";
import { log } from "../../log";
import { errorMessage } from "../../errorMessage";

const PROMPT_KEY = "campaign.liteOverview" as const;

export interface GenerateLiteOverviewInput {
  podcastId: string;
  profileId: string;
  campaignFields?: Record<string, unknown>;
}

/**
 * Returns the generated overview content, or `null` when generation is disabled
 * (admin_management_disabled) or fails for any reason — the caller renders the
 * deterministic-only overview in that case rather than blocking Linear project
 * creation on an LLM call.
 */
export async function generateLiteOverviewContent(
  input: GenerateLiteOverviewInput,
): Promise<CampaignLiteOverview | null> {
  try {
    const { data: guardrails } = await callService(getSeedingGuardrails, undefined);
    if (guardrails.adminManagementDisabled) {
      log.info("campaign activate: lite overview generation skipped (admin_management_disabled)");
      return null;
    }

    if (guardrails.opsRunnerSeedingDebug) {
      const debugOut = await runDebugGenerate(PROMPT_KEY);
      return debugOut.result as CampaignLiteOverview;
    }

    const variables = await hydrateVariables(PROMPT_KEY, {
      podcast_id: input.podcastId,
      profile_id: input.profileId,
      x_handle: "",
      campaign_fields: input.campaignFields,
    });
    const generated = await generateStructured({
      schema: promptRegistry[PROMPT_KEY].outputSchema,
      promptKey: PROMPT_KEY,
      variables,
    });
    return generated.data as CampaignLiteOverview;
  } catch (err) {
    log.error("campaign activate: lite overview generation failed", {
      error: errorMessage(err),
    });
    return null;
  }
}
