import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { campaignActivateJob } from "../queue/jobs/campaignActivate";
import {
  CAMPAIGN_ACTIVATE_MODES,
  DEFAULT_CAMPAIGN_ACTIVATE_MODE,
  type CampaignActivateMode,
} from "../queue/jobs/campaignActivateModes";
import { log } from "../log";
import { errorMessage } from "../errorMessage";

// Thin MCP adapter over the existing campaign-activate job — same call
// POST /campaigns/activate makes (http/routes/campaigns.ts). All business logic
// (Airtable fetch, vote resolution, Linear/Slack/Drive/PostHog, AI seeding, Airtable
// status write-back) lives inside runCampaignActivate; this file must never grow any
// of its own.
export function buildMcpServer(): McpServer {
  const server = new McpServer({ name: "dlogos-ops-runner", version: "1.0.0" });

  // Cast to `any` at the registration boundary only: this repo has two independent
  // zod installs (ops-runner/node_modules/zod and the repo-root one, pulled into the
  // same tsc Program via tsconfig's `include` of the shared schemas/ files) —
  // TypeScript's structural comparison between them makes registerTool/tool's
  // generics blow up with TS2589 regardless of shape complexity (a confirmed
  // upstream fragility: modelcontextprotocol/typescript-sdk#1180). The callback's
  // param keeps an explicit hand-written type so recordId handling stays checked;
  // only the SDK call itself opts out.
  (server.tool as any)(
    "activate_campaign",
    "Activate a campaign for a dLogos 2 Airtable NOMINATIONS record. `mode` selects how " +
      "much of the pipeline runs: 'vote' resolves the podcast + guest (creating the guest " +
      "profile if missing) and casts the nomination vote; 'vote-and-seed' also AI-seeds the " +
      "nomination/podcast/guest pages, ticks the Airtable 'Page Seeded' checkboxes and posts " +
      "the shared seeding notification; 'full' (the default) also creates the Linear project, " +
      "Slack channel, Google Drive folders and PostHog dashboard and writes Lifecycle back. " +
      "Runs in the background — this call only confirms the job was accepted, it does not " +
      "wait for the pipeline to finish.",
    {
      recordId: z.string().min(1).describe("Airtable NOMINATIONS record id, e.g. rec1234567890abcd"),
      mode: z
        .enum(CAMPAIGN_ACTIVATE_MODES)
        .optional()
        .describe(`How much of the pipeline to run. Omit for the default (${DEFAULT_CAMPAIGN_ACTIVATE_MODE}).`),
    },
    async ({ recordId, mode }: { recordId: string; mode?: CampaignActivateMode }) => {
      const resolvedMode = mode ?? DEFAULT_CAMPAIGN_ACTIVATE_MODE;
      try {
        const out = await campaignActivateJob.submit({ recordId, mode: resolvedMode }, recordId);
        return {
          content: [
            {
              type: "text",
              // Deduping is keyed on the record id alone, so an already-active run may be
              // in a DIFFERENT mode than the one asked for — say which, rather than
              // implying this request's mode is what's running. (The HTTP route 409s on
              // that; here the honest report is enough, since a human reads it.)
              text: out.deduped
                ? `Campaign activation for ${recordId} was already running or queued (jobId: ${out.jobId}) — this ${resolvedMode} request did not start a new run.`
                : `Campaign activation submitted for ${recordId} in ${resolvedMode} mode (jobId: ${out.jobId}).`,
            },
          ],
        };
      } catch (err) {
        const message = errorMessage(err);
        log.error("mcp activate_campaign: submit failed", { recordId, mode: resolvedMode, error: message });
        return {
          content: [{ type: "text", text: `Failed to submit campaign activation: ${message}` }],
          isError: true,
        };
      }
    },
  );

  return server;
}
