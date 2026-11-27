import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { validateOperations } from "../../services/writes/validate";
import { hashForDedupe } from "../../services/jobs/dedupe";
import { adminWriteJob } from "../../queue/jobs/adminWrite";
import { getJob } from "../../services/jobs/backgroundJobs";
import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { errorMessage } from "../../errorMessage";

const router = Router();

router.post("/admin/write", async (req, res) => {
  // Same app_configs admin-management guardrail the app resolves before calling
  // ops-runner (services/appConfig getSeedingGuardrails) — applied again here
  // since a direct call to ops-runner bypasses that chokepoint entirely. No-op
  // in production (see constants/appConfigGuardrails).
  const { data: guardrails } = await callService(getSeedingGuardrails, undefined);
  if (guardrails.adminManagementDisabled) {
    res.status(200).json(errorResponse("admin_management_disabled"));
    return;
  }
  const validated = validateOperations(req.body?.operations);
  if (!validated.ok) {
    res.status(400).json({ success: false, error: "Invalid operations", data: { issues: validated.issues } });
    return;
  }
  try {
    const dedupeKey = hashForDedupe(validated.operations);
    const out = await adminWriteJob.submit({ operations: validated.operations }, dedupeKey);
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

router.get("/admin/writes/:id", async (req, res) => {
  try {
    const job = await getJob(req.params.id);
    if (!job) {
      res.status(404).json(errorResponse("Write job not found"));
      return;
    }
    res.status(200).json(successResponse({ status: job.status, result: job.result, error: job.error }));
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

export default router;
