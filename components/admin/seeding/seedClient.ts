// components/admin/seeding/seedClient.ts
// Browser-side client for the async seeding pipeline. Submits generate and save
// jobs through the Admin Hub's Server Actions (app/_shared/admin/seedingActions.ts,
// over services/seeding) and polls until the job resolves. Never talks
// to the worker directly: the service owns attribution and the worker call.

import { PAGE_CONFIG_BUNDLE_SECTION_ID } from "@/constants/seedSectionRegistry";
import {
  manageJobStatusesAction,
  seedJobStatusAction,
  submitGenerateAction,
  submitManageSaveAction,
} from "@/app/_shared/admin/seedingActions";

// Podcast/nomination surfaces populate podcast_id (+ x_handle for nomination).
// Speaker surface populates profile_id (write/match key) + profile_slug (the
// slug-keyed read used by section loadRows — see components/admin/manage/types.ts).
export type SeedClientContext = {
  podcast_id?: string;
  x_handle?: string;
  profile_id?: string;
  profile_slug?: string;
};

/** Narrow a ModalContext (which carries every surface's fields, many optional)
 *  down to the wire shape a save/generate POST actually sends. Single source
 *  for this narrowing — used by both useSeedingFlow and useManageDrafts so the
 *  three surfaces' context-building doesn't drift across call sites. */
export function toSeedClientContext(ctx: {
  podcast_id?: string;
  x_handle?: unknown;
  profile_id?: string;
  profile_slug?: string;
}): SeedClientContext {
  return {
    ...(ctx.podcast_id !== undefined ? { podcast_id: ctx.podcast_id } : {}),
    x_handle: String(ctx.x_handle ?? ""),
    ...(ctx.profile_id !== undefined ? { profile_id: ctx.profile_id } : {}),
    ...(ctx.profile_slug !== undefined ? { profile_slug: ctx.profile_slug } : {}),
  };
}

// Poll cadence per section. Kept at 2.5s (not faster): generations take 15–60s,
// so a tighter interval just multiplies load — the modal polls once per selected
// section every tick, all on one per-IP rate-limit bucket, and Server Actions run
// one at a time per client. 2.5s keeps the fan-out under the limit while staying
// responsive.
const DEFAULT_INTERVAL_MS = 2500;
// Generous ceiling: web-search-backed generations (Claude web_search / grok Live
// Search) legitimately run for minutes. Kept ABOVE the worker's per-request SDK
// timeout (config.llmRequestTimeoutMs, 12m) so a genuinely stuck request fails
// fast on the worker with a real error and surfaces here as a failed job —
// rather than this client hitting its own deadline first and masking the cause.
const DEFAULT_TIMEOUT_MS = 900_000;
const GENERIC_MESSAGE = "Something went wrong. Please try again.";

/** Error carrying a user-facing `message` (for toasts) and a developer-facing
 *  `detail` (for the Copy action / logs) — the {success,data,message,error} split. */
export class SeedError extends Error {
  detail: string;
  constructor(message: string, detail: string) {
    super(message);
    this.name = "SeedError";
    this.detail = detail;
  }
}

type JobLifecycle = "queued" | "running" | "succeeded" | "failed";
interface JobStatus {
  status: JobLifecycle;
  result?: unknown;
  // Worker generation stats (provider/model/tokens/elapsed) ride along on the
  // succeeded poll; opaque here and mapped to GenerateStats by the caller.
  stats?: unknown;
  error?: string | null;
}

/** A resolved generation: the worker's `result` payload plus its `stats`
 *  (tokens/elapsed), so the modal can show token usage beside wall-clock time. */
export type PollResult = { result: unknown; stats?: unknown };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Envelope = { success?: boolean; data?: unknown; message?: string; error?: string | null };

/** The envelope's data, or a SeedError carrying its user sentence and its code. */
async function unwrap(call: Promise<Envelope>): Promise<unknown> {
  let json: Envelope;
  try {
    json = await call;
  } catch {
    throw new SeedError(GENERIC_MESSAGE, "server_action_unreachable");
  }
  if (!json?.success) throw new SeedError(json?.message || GENERIC_MESSAGE, json?.error || "request_failed");
  return json.data;
}

/** The job a save submit queued, or null when the server signals noop (nothing to write). */
function savedJobId(data: unknown): string | null {
  const out = data as { jobId?: string | null; noop?: boolean } | undefined;
  if (out?.noop || out?.jobId == null) return null;
  return out.jobId;
}

export async function submitGenerate(
  sectionId: string,
  context: SeedClientContext,
  accessToken: string,
  providerOverride?: string,
): Promise<string> {
  const body = { section_id: sectionId, context, ...(providerOverride ? { providerOverride } : {}) };
  const jobId = ((await unwrap(submitGenerateAction(accessToken, body))) as { jobId?: string } | undefined)?.jobId;
  if (!jobId) throw new SeedError(GENERIC_MESSAGE, "seed submit returned no jobId");
  return jobId;
}

/**
 * Submit a batched OpsQueue for a single section as an ops-runner save job.
 * Returns the jobId string when the server enqueues the job, or null when the
 * server signals noop (empty queue, nothing to write).
 */
export async function submitSaveQueue(
  sectionId: string,
  queue: { inserts: unknown[]; updates: unknown[]; deletes: string[] },
  context: SeedClientContext,
  accessToken: string,
  postAsDlogos: boolean,
): Promise<string | null> {
  return savedJobId(
    await unwrap(submitManageSaveAction(accessToken, { section_id: sectionId, queue, context, postAsDlogos })),
  );
}

/**
 * Submit several page_config-writing sections as ONE bundled save job. The server
 * runs each section's buildWriteOps and concatenates the ops into a single
 * ops-runner job (executed sequentially), so the read-modify-write merges into the
 * one podcasts.page_config column never race — no atomic-merge RPC needed.
 * Returns the jobId, or null when the server signals noop. Throws SeedError.
 */
export async function submitPageConfigBundle(
  sections: { sectionId: string; queue: { inserts: unknown[]; updates: unknown[]; deletes: string[] }; postAsDlogos: boolean }[],
  context: SeedClientContext,
  accessToken: string,
): Promise<string | null> {
  return savedJobId(
    await unwrap(
      submitManageSaveAction(accessToken, {
        section_id: PAGE_CONFIG_BUNDLE_SECTION_ID,
        sections: sections.map((s) => ({ section_id: s.sectionId, queue: s.queue, postAsDlogos: s.postAsDlogos })),
        context,
      }),
    ),
  );
}

/**
 * Submit a page_config save.
 * Returns the jobId string when the server enqueues the job, or null when the
 * server signals noop. Throws SeedError on failure.
 */
export async function submitPageConfig(
  pageConfig: unknown,
  context: SeedClientContext,
  accessToken: string,
  // Page-heading override. Pass `{ customTitle }` (value may be null to clear) only
  // when the admin edited the title; omit the option to leave it untouched. When
  // pageConfig is undefined this becomes a custom_title-only save.
  opts?: { customTitle?: string | null },
): Promise<string | null> {
  const includeCustomTitle = opts !== undefined && "customTitle" in opts;
  return savedJobId(
    await unwrap(
      submitManageSaveAction(accessToken, {
        section_id: "page_config",
        ...(pageConfig !== undefined ? { pageConfig } : {}),
        ...(includeCustomTitle ? { custom_title: opts!.customTitle ?? null } : {}),
        context,
      }),
    ),
  );
}

/** Manage's batch poll: `{ [jobId]: { status, result, error } }`. Throws on a failed poll. */
export async function fetchManageJobStatuses(
  jobIds: string[],
  accessToken: string,
): Promise<Record<string, { status: string; result?: unknown; error?: string | null }>> {
  if (jobIds.length === 0) return {};
  const json = await manageJobStatusesAction(accessToken, jobIds);
  if (!json.success) throw new Error(json.error || "status poll failed");
  return (json.data ?? {}) as Record<string, { status: string; result?: unknown; error?: string | null }>;
}

export async function pollJob(
  jobId: string,
  accessToken: string,
  opts: { intervalMs?: number; timeoutMs?: number } = {},
): Promise<PollResult> {
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const status = (await unwrap(seedJobStatusAction(accessToken, jobId))) as JobStatus;
    if (status.status === "succeeded") return { result: status.result, stats: status.stats };
    if (status.status === "failed") {
      throw new SeedError("Seeding failed. Please try again.", status.error || "Seeding job failed");
    }
    if (Date.now() > deadline) {
      throw new SeedError("Seeding timed out. Please try again.", "Seeding job timed out");
    }
    await sleep(intervalMs);
  }
}
