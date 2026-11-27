// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { defineBackgroundJob } from "../defineBackgroundJob";
import { getDb } from "../../db";
import { recordSupporterEvent, getResendClient, isResendSyncEnabled } from "../../services/resend";
import type { SupporterPayload } from "@/constants/resend";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export const RESEND_SUPPORTER_EVENT_TYPE = "resend-supporter-event";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface ResendSupporterEventBody {
  eventKey: string;
  payload: SupporterPayload;
  sourceId: string;
}

interface ResendSupporterEventPayload extends ResendSupporterEventBody {
  jobId: string;
}

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export const resendSupporterEventJob = defineBackgroundJob<ResendSupporterEventBody, ResendSupporterEventPayload>({
  type: RESEND_SUPPORTER_EVENT_TYPE,
  concurrency: 1, // serial Resend lane — the rate-safety guarantee
  work: async ({ eventKey, payload }) => {
    await recordSupporterEvent(eventKey, payload, {
      resend: getResendClient(),
      db: await getDb(),
      enabled: isResendSyncEnabled(),
    });
    return { result: { eventKey } };
  },
});
