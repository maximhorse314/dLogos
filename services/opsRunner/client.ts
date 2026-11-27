// services/opsRunner/client.ts
// Server-ONLY client for the ops-runner worker. The single module that talks to
// the worker — never import this from a browser/client component. Env vars
// OPS_RUNNER_URL + WORKER_API_KEY are server-only (no NEXT_PUBLIC_).
//
// No `import "server-only"`: services import no framework code (ops-runner runs
// them under plain Node). Callers are Server Actions, kept routes and ops-runner.
//
// Every failure (not configured, demo mode, timeout, non-JSON, `success: false`)
// throws `AppError("unavailable")` with the worker's reason in `details` (logged,
// never sent to a client); callers word it in their `effects`.

import { parseEffect, type EffectKey, type EffectPayload } from "@/constants/effect_registry";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import type { SupporterPayload } from "@/constants/resend";
import { AppError, reportError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";

export interface SubmitResult {
  jobId: string;
  deduped: boolean;
}

export type JobLifecycleStatus = "queued" | "running" | "succeeded" | "failed";

export interface JobStatus<T = unknown> {
  status: JobLifecycleStatus;
  result?: T;
  stats?: unknown;
  error?: string | null;
}

// Generic write operation accepted by the worker's /admin/write endpoint.
// Local structural type — the app does not import worker code; the worker
// validates against its own policy.
export type WriteOp =
  | { table: string; action: "insert"; rows: Record<string, unknown>[] }
  | { table: string; action: "upsert"; rows: Record<string, unknown>[]; onConflict?: string }
  | { table: string; action: "update"; values: Record<string, unknown>; match: Record<string, unknown> }
  // Shallow JSONB merge of `patch` into a column (podcasts.page_config) at the DB.
  | { table: string; action: "merge"; patch: Record<string, unknown>; match: Record<string, unknown> }
  | { table: string; action: "delete"; match: Record<string, unknown> };

/** The worker could not answer: `unavailable`, with its reason (and HTTP status) as details. */
function opsRunnerFailed(reason: string, status?: number): AppError {
  return new AppError("unavailable", { details: { service: "ops-runner", reason, ...(status !== undefined ? { status } : {}) } });
}

function getConfig(): { baseUrl: string; apiKey: string } {
  // Demo mode: ops-runner is out of demo scope. Fail closed with the demo
  // pointer instead of the generic not-configured error - and never make a
  // real call even when the dev's .env.local has worker creds.
  if (isDemoMode()) {
    throw opsRunnerFailed(
      "[demo] unmocked boundary: ops-runner (see mocks/demo/OUT_OF_DEMO_SCOPE.ts)",
    );
  }
  const baseUrl = process.env.OPS_RUNNER_URL;
  const apiKey = process.env.WORKER_API_KEY;
  if (!baseUrl || !apiKey) {
    throw opsRunnerFailed(
      "ops-runner is not configured: set OPS_RUNNER_URL and WORKER_API_KEY",
    );
  }
  return { baseUrl: baseUrl.replace(/\/$/, ""), apiKey };
}

// Hard ceiling on any single ops-runner round-trip. Every call here is a quick
// submit or status poll (the long-running work is polled, not awaited inline), so
// a request that hasn't returned in this window is a hung connection. Without
// this the Next serverless function would block until the platform kills it
// (Vercel FUNCTION_INVOCATION_FAILED) — which is exactly what made the Manage
// modal's status poll 500 and the modal hang on "Saving…" forever.
const REQUEST_TIMEOUT_MS = 20_000;

async function request<T>(path: string, init: { method: string; body?: unknown }): Promise<T> {
  const { baseUrl, apiKey } = getConfig();
  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: init.method,
      headers: {
        "x-api-key": apiKey,
        ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    throw opsRunnerFailed(
      aborted
        ? `ops-runner request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`
        : `ops-runner request failed: ${err instanceof Error ? err.message : "network error"}`,
    );
  } finally {
    clearTimeout(timer);
  }
  let json: { success: boolean; error: string | null; data: T | null };
  try {
    json = await res.json();
  } catch {
    // A non-JSON body almost always means we hit something other than the API
    // (e.g. a 404 HTML page when the endpoint isn't deployed). Phrase it for the
    // reader, not in wire terms.
    throw opsRunnerFailed(
      res.status === 404
        ? "seeding endpoint not found (HTTP 404)"
        : `invalid response from ops-runner (HTTP ${res.status})`,
      res.status,
    );
  }
  if (!res.ok || !json.success) {
    throw opsRunnerFailed(json?.error ?? `ops-runner error (HTTP ${res.status})`, res.status);
  }
  if (json.data === null || json.data === undefined) {
    throw opsRunnerFailed(`ops-runner returned an empty response (HTTP ${res.status})`, res.status);
  }
  return json.data;
}

export function submitGeneration(body: {
  promptKey: string;
  // Identifying context only (podcast_id / x_handle / profile_id) — ops-runner
  // hydrates the prompt's variables itself, right before calling the LLM (see
  // ops-runner/src/campaigns/seeding/hydrateVariables.ts, single-sourced for both
  // this admin-UI flow and campaign-activate's native seeding leg).
  context: { podcast_id?: string; x_handle: string; profile_id?: string };
  providerOverride?: string;
  // Non-production only: when true, ops-runner returns dummy data after a
  // simulated delay instead of calling the LLM. Set by the route from the
  // env-gated `ops_runner_seeding_debug` app_config (never by the browser).
  debug?: boolean;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/ai/generate", { method: "POST", body });
}

export function submitWrite(operations: WriteOp[]): Promise<SubmitResult> {
  return request<SubmitResult>("/admin/write", { method: "POST", body: { operations } });
}

/**
 * "Make sure this page has its seeded content" — the generalized seeding request, for
 * callers that are not activating a campaign.
 *
 * Prefer this over submitGeneration + submitWrite for anything page-shaped: it wraps the
 * worker's runScopedSeeding, so BOTH app_configs guardrails apply
 * (admin_management_disabled and ops_runner_seeding_debug). Going through /ai/generate
 * directly enforces only the debug default, so a caller wired that way would spend LLM
 * tokens with the kill-switch on and fail at the write.
 *
 * Async by design: a full page can be many LLM calls, so this returns a jobId to poll
 * via getJob rather than blocking a serverless function for the duration.
 *
 * SERVER-SIDE ONLY, like every method here — the worker is admin-only and its API key
 * must never reach the client bundle.
 */
export function submitSeedingEnsure(body: {
  /** Omit to seed every scope the supplied ids can serve. */
  scopes?: Array<"podcast" | "nomination" | "speaker">;
  podcast_id?: string;
  profile_id?: string;
  /** Absent for an X-less nominee. */
  x_handle?: string;
  /**
   * Omit to seed only what the missing-data check reports absent. Provide to seed exactly
   * these sections whether or not they already have data — that is how a backfill (e.g.
   * adding tags to already-categorised pages) is requested.
   */
  sections?: string[];
}): Promise<SubmitResult> {
  return request<SubmitResult>("/seeding/ensure", { method: "POST", body });
}

/**
 * Ask the worker to generate a batch of polls.
 *
 * Async by design like submitSeedingEnsure: one run is a grounded probe plus a
 * generation per candidate, well past a serverless function's patience, so this
 * returns a jobId to poll via getJob.
 *
 * SERVER-SIDE ONLY — the worker is admin-only and its API key must never reach
 * the client bundle.
 */
export function submitPollsGenerate(body: {
  /** How many polls to try to publish. Falls back to the app_configs setting. */
  count?: number;
  /** Restrict this run to one subject type. Omit for the configured mix. */
  subjectType?: "nomination" | "speaker" | "podcast";
  /** Force a specific archetype (admin "generate one like this"). */
  archetype?: string;
  /** Non-production: fixtures instead of a model call. */
  debug?: boolean;
  /** Who asked, for the run log. */
  requestedBy?: string;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/polls-generate", { method: "POST", body });
}

/**
 * Post to X: either the milestone events the dispatcher claimed, or ONE
 * hand-written post an admin composed in the hub.
 *
 * EXACTLY ONE of `eventIds` / `manual` — the worker's own zod refuses both and
 * neither. The admin hub only ever sends `manual`: the event path belongs to the
 * dispatcher (pg_cron -> Edge Function -> here), and an admin route that could
 * hand it a list of event ids would be a way to flush the pending backlog by
 * hand, which is precisely what the posting switch exists to prevent.
 *
 * Async by design: a batch is a sequence of network calls to X, so this returns
 * a jobId. The hub polls `GET /api/v2/admin/hub/milestones` for the resulting
 * row rather than the job — the row is what an admin cares about.
 *
 * SERVER-SIDE ONLY, like every method here.
 */
export function submitMilestonePost(body: {
  /** Dispatcher path. Not used by the admin hub — see above. */
  eventIds?: string[];
  manual?: {
    entity: { kind: "podcast" | "speaker" | "nomination"; podcastId?: string | null; profileId?: string | null };
    /** Null for a composer post with no milestone behind it. */
    ruleKey?: MilestoneRuleKey | null;
    text: string;
    cardUrl?: string | null;
    /** True writes a `test_mode` row and sends nothing. */
    test: boolean;
    /** The admin's email, from the gate. */
    postedBy: string;
  };
  requestedBy?: string;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/milestone-post", { method: "POST", body });
}

/**
 * Resolve posts whose send never answered by matching the account's own
 * timeline. Idempotent: it only ever promotes `ambiguous` to `sent`, so calling
 * it twice cannot create anything.
 */
export function submitMilestoneReconcile(body: { requestedBy?: string } = {}): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/milestone-reconcile", { method: "POST", body });
}

/**
 * Resolve YouTube videos for episodes of watched shows.
 *
 * Async by design: a sweep is one Podchaser round trip per show plus a write per
 * episode. The caller does not wait on it — the result is rows in `episodes`,
 * not a response payload.
 *
 * SERVER-SIDE ONLY, like every method here.
 */
export function submitEpisodeVideoResolve(body: {
  /** Recent episodes requested per show. */
  lookback?: number;
  /** Shows handled in one run — the budget lever. */
  maxPodcasts?: number;
  /** ISO instant; episodes checked before it are looked at again. */
  recheckBefore?: string;
} = {}): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/episode-video-resolve", { method: "POST", body });
}

/**
 * Research catalysts for one nomination (Gemini + profile resolution + X checks).
 * Callers claim the run first (claim_catalyst_research) and fire this without
 * waiting; the result is rows in nomination_catalysts, not a response payload.
 *
 * SERVER-SIDE ONLY, like every method here.
 */
export function submitCatalystResearch(body: { podcast_id: string; nominee_profile_id: string }): Promise<SubmitResult> {
  return request<SubmitResult>("/jobs/catalyst-research", { method: "POST", body });
}

/**
 * A SIDE EFFECT, handed to ops-runner's `side-effect` job (the registry: `constants/effect_registry.ts`):
 * the one way the app sets off a notification, a Slack post or an X lookup. Fire and forget, for an
 * action's `effects` inside `after()`: it never throws; a payload the registry refuses or a submit that
 * fails is reported (`reportError`), never the action's failure. Demo mode sends nothing (ops-runner is
 * out of demo scope). docs/features/ops-runner/architecture.md, "Side effects".
 */
export async function submitEffect<K extends EffectKey>(key: K, payload: EffectPayload<K>): Promise<void> {
  if (isDemoMode()) return;
  try {
    const parsed = parseEffect(key, payload);
    if (!parsed.ok) throw new AppError("invalid_input", { details: { reason: parsed.error } });
    await request<SubmitResult>("/effects", { method: "POST", body: parsed.effect });
  } catch (error) {
    reportError(error, { where: `effect ${key}: submit` });
  }
}

export function getJob(jobId: string): Promise<JobStatus> {
  return request<JobStatus>(`/jobs/${encodeURIComponent(jobId)}`, { method: "GET" });
}

// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events. Do not use from app/. See docs/features/api/route-ledger.md.
/** @deprecated The Resend supporter-event sync is retired (architecture v2): the app fires no Resend events. Only the frozen pledge paths and Pages API routes still call it. */
export function submitSupporterEvent(body: {
  eventKey: string;
  payload: SupporterPayload;
  sourceId: string;
}): Promise<SubmitResult> {
  return request<SubmitResult>("/resend/supporter-event", { method: "POST", body });
}
