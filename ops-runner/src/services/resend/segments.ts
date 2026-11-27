// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { eq } from "drizzle-orm";
import { resendSegments } from "@/db/schema";
import type { SegmentDescriptor } from "@/constants/resend";
import type { ResendDeps } from "./types";
import { callResend } from "./callResend";

/** The cached Resend id for a segment key (`resend_segments`, ops-runner's own rebuildable cache). */
async function readId(deps: ResendDeps, key: string): Promise<string | null> {
  const [row] = await deps.db.select({ id: resendSegments.resendSegmentId }).from(resendSegments).where(eq(resendSegments.key, key)).limit(1);
  return row?.id ?? null;
}

/**
 * Cache → create-if-missing → race-safe claim. Returns the canonical id (or null).
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function ensureSegment(desc: SegmentDescriptor, deps: ResendDeps): Promise<string | null> {
  const cached = await readId(deps, desc.key);
  if (cached) return cached;

  const created = await callResend(() => deps.resend.segments.create({ name: desc.name }));
  const newId = created.data?.id;
  if (!newId) {
    console.error(`[resend] segment create failed for ${desc.key}`, created.error);
    return null;
  }

  await deps.db.insert(resendSegments).values({ key: desc.key, name: desc.name, resendSegmentId: newId }).onConflictDoNothing({ target: resendSegments.key });

  const canonical = (await readId(deps, desc.key)) ?? newId;
  if (canonical !== newId) {
    try { await callResend(() => deps.resend.segments.remove(newId)); } catch { /* best-effort orphan cleanup */ }
  }
  return canonical;
}

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export async function ensureSegments(descs: SegmentDescriptor[], deps: ResendDeps): Promise<string[]> {
  const ids: string[] = [];
  for (const d of descs) {
    const id = await ensureSegment(d, deps);
    if (id) ids.push(id);
  }
  return ids;
}

/**
 * Fallback path only (the create-with-segments call covers the happy path).
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export async function addToSegments(email: string, segmentIds: string[], deps: ResendDeps): Promise<void> {
  for (const segmentId of segmentIds) {
    try {
      const res = await callResend(() => deps.resend.contacts.segments.add({ email, segmentId }));
      if (res?.error) console.error(`[resend] add ${email} to segment ${segmentId}`, res.error);
    } catch (err) {
      console.error(`[resend] add ${email} to segment ${segmentId} failed`, err);
    }
  }
}
