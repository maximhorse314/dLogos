// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { Router } from "express";
import { successResponse, errorResponse } from "../respond";
import { isResendSyncEnabled } from "../../services/resend";
import { resendSupporterEventJob } from "../../queue/jobs/resendSupporterEvent";
import { errorMessage } from "../../errorMessage";

const router = Router();

function validate(body: unknown): { ok: true; value: { eventKey: string; sourceId: string; payload: any } } | { ok: false } {
  if (!body || typeof body !== "object") return { ok: false };
  const b = body as Record<string, unknown>;
  const p = b.payload as Record<string, unknown> | undefined;
  if (typeof b.eventKey !== "string" || typeof b.sourceId !== "string" || !p) return { ok: false };
  if (typeof p.email !== "string" || typeof p.occurredAt !== "string") return { ok: false };
  return { ok: true, value: { eventKey: b.eventKey, sourceId: b.sourceId, payload: p } };
}

router.post("/resend/supporter-event", async (req, res) => {
  const v = validate(req.body);
  if (!v.ok) {
    res.status(400).json(errorResponse("Invalid supporter-event payload"));
    return;
  }
  // Gate lives in the worker env — short-circuit (no job) when off.
  if (!isResendSyncEnabled()) {
    res.status(200).json(successResponse({ skipped: true }));
    return;
  }
  try {
    const out = await resendSupporterEventJob.submit(
      { eventKey: v.value.eventKey, sourceId: v.value.sourceId, payload: v.value.payload },
      v.value.sourceId
    );
    res.status(out.deduped ? 200 : 202).json(successResponse(out));
  } catch (err) {
    res.status(500).json(errorResponse(errorMessage(err)));
  }
});

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export default router;
