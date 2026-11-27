import { AppError, reportError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { UPLOAD_STAGING_BUCKET } from "./policies";

/**
 * The uploads service's only door to Supabase Storage (service role; signed upload URLs bypass
 * RLS, so no INSERT policy is needed on any bucket). Storage failures are unexpected: they are
 * thrown raw for `callService` to report. Mocked in tests.
 *
 * Fails closed (`uploads_unavailable`) in demo mode (no real Storage, demo-mode playbook rule 3)
 * and while the private staging bucket does not exist yet (an engineer step, the uploads design §3).
 */

function bucket(name: string) {
  if (isDemoMode()) throw new AppError("uploads_unavailable", { details: { reason: "demo mode" } });
  return createBackendServiceRoleClient().storage.from(name);
}
const staging = () => bucket(UPLOAD_STAGING_BUCKET);

/** Storage answers "Bucket not found" until the engineer creates `uploads-pending`. */
const bucketMissing = (error: unknown) => /bucket not found/i.test(String((error as { message?: unknown } | null)?.message ?? ""));

function orThrow<T>(result: { data: T | null; error: unknown }, what: string): T {
  if (result.error || result.data === null) throw new Error(`[uploads] ${what} failed`, { cause: result.error });
  return result.data;
}

/** A signed URL the browser uploads one object to (Supabase: valid 2 hours, not configurable). */
export async function signStagedUpload(path: string): Promise<{ signedUrl: string; token: string; path: string }> {
  const signed = await staging().createSignedUploadUrl(path);
  if (signed.error && bucketMissing(signed.error)) {
    // Reported once per refusal so the missing bucket is seen; the fan hears `uploads_unavailable`.
    reportError(signed.error, { where: "uploads.signStagedUpload", bucket: UPLOAD_STAGING_BUCKET });
    throw new AppError("uploads_unavailable", { details: { bucket: UPLOAD_STAGING_BUCKET }, cause: signed.error });
  }
  return orThrow(signed, "sign upload");
}

/** The stored object's size and Content-Type, or null when nothing was uploaded at `path`. */
export async function statStaged(path: string): Promise<{ bytes: number; contentType: string } | null> {
  const { data: exists } = await staging().exists(path);
  if (!exists) return null;
  const info = orThrow(await staging().info(path), "stat upload");
  const meta = (info.metadata ?? {}) as { size?: number; mimetype?: string };
  return { bytes: Number(info.size ?? meta.size ?? 0), contentType: String(info.contentType ?? meta.mimetype ?? "") };
}

/** The first `n` bytes of a staged object, through a one-minute signed URL and a Range read. */
export async function readStagedHead(path: string, n: number): Promise<Uint8Array> {
  const { signedUrl } = orThrow(await staging().createSignedUrl(path, 60), "sign read");
  const res = await fetch(signedUrl, { headers: { Range: `bytes=0-${n - 1}` } });
  if (!res.ok || !res.body) throw new Error(`[uploads] read upload failed (${res.status})`);
  const reader = res.body.getReader();
  const head = new Uint8Array(n);
  let filled = 0;
  while (filled < n) {
    const { done, value } = await reader.read();
    if (done) break;
    const take = value.subarray(0, n - filled);
    head.set(take, filled);
    filled += take.length;
  }
  await reader.cancel();
  return head.subarray(0, filled);
}

/** A staged object's bytes (the only upload whose bytes reach a function: transcription audio). */
export async function downloadStaged(path: string): Promise<Uint8Array> {
  const blob = orThrow(await staging().download(path), "download upload");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Moves a checked object out of staging into its destination bucket. */
export async function promoteStaged(path: string, toBucket: string, toPath: string): Promise<void> {
  orThrow(await staging().move(path, toPath, { destinationBucket: toBucket }), "promote upload");
}

export async function removeStaged(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  orThrow(await staging().remove(paths), "remove uploads");
}

/** Names directly under `prefix` in staging (folders included), every page of them. */
export async function listStaged(prefix: string): Promise<string[]> {
  const PAGE = 1000;
  const names: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = orThrow(await staging().list(prefix, { limit: PAGE, offset }), "list uploads") as Array<{ name: string }>;
    names.push(...page.map((o) => o.name));
    if (page.length < PAGE) return names;
  }
}

export const publicUrlOf = (bucketName: string, path: string): string => bucket(bucketName).getPublicUrl(path).data.publicUrl;
