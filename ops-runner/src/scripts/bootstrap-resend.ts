// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
/**
 * One-off, idempotent provisioning of the Resend registry into a Resend workspace.
 * Creates every contact property, every global segment (recorded in resend_segments),
 * and the campaign.voted event definition — create-if-missing, never overwriting.
 * Reusable: this is the Phase-3 bootstrap-resend provisioning workflow — run it once per workspace.
 *
 * Run (testnet first, then prod):
 *   RESEND_API_KEY=… DATABASE_URL_POOLER=… \
 *     bash -c 'cd ops-runner && npx tsx src/scripts/bootstrap-resend.ts'
 */
import { CONTACT_PROPERTIES, GLOBAL_SEGMENTS, EVENT_REGISTRY, BASE_AUTOMATIONS } from "@/constants/resend";
import { ensureSegment } from "../services/resend/segments";
import { getResendClient } from "../services/resend";
import { isResendAlreadyExists } from "../services/resend/errors";
import { callResend } from "../services/resend/callResend";
import { getDb } from "../db";
import type { ResendDeps } from "../services/resend";

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export async function provisionResend(
  deps: ResendDeps
): Promise<{ properties: number; segments: number; events: number }> {
  // Counts reflect what's actually PROVISIONED (created or already-present), not just
  // attempted — a definition that hard-fails (a non-"already exists" error, or a segment
  // ensure that returns null) is logged and NOT counted, so the summary can't overstate.
  let properties = 0;
  let segments = 0;
  let events = 0;

  // 1. Properties — create-if-missing.
  for (const def of CONTACT_PROPERTIES) {
    const { error } = await callResend(() =>
      deps.resend.contactProperties.create({
        key: def.key,
        type: def.type as "string",
        ...(def.fallbackValue != null ? { fallbackValue: def.fallbackValue } : {}),
      } as any)
    );
    if (error && !isResendAlreadyExists(error)) {
      console.error(`[provision] property ${def.key} failed`, error);
    } else {
      properties++;
    }
  }

  // 2. Global segments — reuse ensureSegment so each is created AND recorded in resend_segments.
  // (ensureSegment already wraps its own Resend calls in callResend — do NOT double-wrap.)
  for (const seg of Object.values(GLOBAL_SEGMENTS)) {
    const id = await ensureSegment(seg, deps);
    if (id) segments++;
  }

  // 3. Event definitions — one per registered event (generic POST; no typed SDK surface).
  for (const entry of Object.values(EVENT_REGISTRY)) {
    const { error: evErr } = await callResend(() =>
      deps.resend.post("/events", { name: entry.resendEvent })
    );
    if (evErr && !isResendAlreadyExists(evErr)) {
      console.error(`[provision] event ${entry.resendEvent} failed`, evErr);
    } else {
      events++;
    }
  }

  return { properties, segments, events };
}

async function main(): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  // The segment cache (resend_segments) is read and written through the app's Drizzle client.
  if (!apiKey || !process.env.DATABASE_URL_POOLER) {
    console.error("[provision] missing env: need RESEND_API_KEY, DATABASE_URL_POOLER");
    process.exit(1);
  }
  console.warn(
    "[provision] provisioning the Resend workspace for the supplied RESEND_API_KEY — ensure it's the intended (testnet first) workspace."
  );
  const deps: ResendDeps = {
    resend: getResendClient(),
    db: await getDb(),
    enabled: true,
  };
  const result = await provisionResend(deps);
  console.log(
    `[provision] done — properties: ${result.properties}, global segments: ${result.segments}, events: ${result.events}`
  );
  console.log(
    "[provision] reminder — ensure these automations/templates exist in the Resend dashboard " +
      "(marketing-owned; NOT created by this script):"
  );
  for (const a of BASE_AUTOMATIONS) {
    console.log(`  - ${a.key} (on ${a.triggerEvent}): ${a.purpose}`);
  }
}

// Only run when invoked directly (not when imported by the test).
if (require.main === module) {
  main().catch((err) => {
    console.error("[provision] fatal", err);
    process.exit(1);
  });
}
