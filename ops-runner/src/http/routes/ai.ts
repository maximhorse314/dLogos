import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { isPromptKey } from "@/constants/ai_prompt_registry";
import { dedupeKeyFor } from "../../services/jobs/dedupe";
import { getJob } from "../../services/jobs/backgroundJobs";
import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { aiGenerateJob, type AiGenerateBody } from "../../queue/jobs/aiGenerate";
import { errorMessage } from "../../errorMessage";

const router = Router();

async function acceptOne(body: AiGenerateBody): Promise<{ jobId: string; deduped: boolean }> {
  const dedupeKey = dedupeKeyFor(body.promptKey, body.context, body.providerOverride);
  return aiGenerateJob.submit(body, dedupeKey);
}

// Same app_configs seeding guardrail the app resolves before calling ops-runner
// (services/appConfig getSeedingGuardrails) — applied again here since a direct
// call to ops-runner bypasses that chokepoint entirely. Only fills in `debug`
// when the caller didn't already set it explicitly — an explicit request always
// wins, this only closes the gap where a non-prod caller forgot to set it.
async function applySeedingDebugDefault(body: AiGenerateBody): Promise<AiGenerateBody> {
  if (typeof body.debug === "boolean") return body;
  const { data: guardrails } = await callService(getSeedingGuardrails, undefined);
  return { ...body, debug: guardrails.opsRunnerSeedingDebug };
}

router.post("/ai/generate", async (req, res) => {
  const body = (req.body ?? {}) as AiGenerateBody;
  if (!isPromptKey(body.promptKey)) {
    res.status(400).json(errorResponse(`Unknown prompt key: ${body.promptKey}`));
    return;
  }
  try {
    const out = await acceptOne(await applySeedingDebugDefault(body));
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

router.post("/ai/generate/batch", async (req, res) => {
  const items = (req.body?.items ?? []) as AiGenerateBody[];
  for (const it of items) {
    if (!isPromptKey(it.promptKey)) {
      res.status(400).json(errorResponse(`Unknown prompt key: ${it.promptKey}`));
      return;
    }
  }
  try {
    const jobs = [];
    for (const it of items) jobs.push(await acceptOne(await applySeedingDebugDefault(it)));
    res.status(202).json(successResponse({ jobs }));
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

router.get("/ai/generations/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Generation not found"));
      return;
    }
    res.status(200).json(
      successResponse({ status: job.status, result: job.result, stats: job.stats, error: job.error }),
    );
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

export default router;
