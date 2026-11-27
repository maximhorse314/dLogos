// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import type { Resend } from "resend";
import type { Db } from "@/db/client";
import type { SupporterPayload } from "@/constants/resend";

export type { SupporterPayload };

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export interface ResendDeps {
  resend: Resend;
  db: Db;
  enabled: boolean;
}
