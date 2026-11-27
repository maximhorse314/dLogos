import type { Db } from "@/db/client";
import { AppError, logEvent } from "@/lib/errors";
import { getSeedSection, PAGE_CONFIG_BUNDLE_SECTION_ID } from "@/constants/seedSectionRegistry";
import { getJob, submitGeneration, type JobStatus, type SubmitResult } from "@/services/opsRunner";
import { getSeedingGuardrails } from "@/services/appConfig";
import { ANY_PODCAST, requireHubRole, type HubActor } from "@/services/admin/actor";
import {
  parseBundleSections,
  parseContentQueue,
  parseSaveContext,
  runContentSaveJob,
  runPageConfigBundleSaveJob,
  runPageConfigSaveJob,
  sectionContextRequirements,
  type SaveJobResult,
} from "./saves";

/**
 * THE SEEDING AND MANAGE JOBS: submit a generation (Seed), submit a save (Seed's review and every
 * Manage section), and poll the jobs ops-runner runs. Called by the Admin Hub's Server Actions
 * (`app/_shared/admin/seedingActions.ts`), whose `guard` (`auth: "hub"`) hands the verified caller
 * as `actor`. The grant is checked here (`requireHubRole`) against the podcast the request's context
 * names: a manager's writes stay inside their podcast (checked per row) and are never posted as the
 * dLogos account; a manager may not touch a speaker section (a profile spans every podcast).
 *
 * Non-production guardrails (`getSeedingGuardrails`): debug generation, and the admin-management
 * kill switch (`admin_management_disabled`), which refuses before ops-runner is called.
 */

export interface JobPoll {
  status: string;
  result: unknown;
  error: string | null | undefined;
}

// Structured logs for the seeding pipeline: shapes, ids and statuses only, never row payloads.
const seedLog = (level: "info" | "warn" | "error", event: string, fields: Record<string, unknown>) => logEvent(level, `seed ${event}`, { tag: "seed", ...fields });

const missingContext = (sectionId: string | undefined) => new AppError("invalid_input", { details: { reason: "missing_context", section_id: sectionId } });

/** Accepts a list, a comma string or one id; at most 50, to bound the load. */
export function parseJobIds(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  return list
    .map((s) => String(s).trim())
    .filter(Boolean)
    .slice(0, 50);
}

/**
 * Manage's batch status poll: `{ [jobId]: { status, result, error } }`. A failed read for one id
 * answers that id as failed without failing the others. Job ids are unguessable and handed to
 * whoever submitted them, so any hub caller may poll (`ANY_PODCAST`).
 */
export async function pollManageJobs(db: Db, input: { jobIds: string[]; actor: HubActor }): Promise<Record<string, JobPoll>> {
  await requireHubRole(db, { actor: input.actor, podcastId: ANY_PODCAST });
  const entries = await Promise.all(
    input.jobIds.map(async (id) => {
      try {
        const s = await getJob(id);
        return [id, { status: s.status, result: s.result, error: s.error }] as const;
      } catch (error) {
        seedLog("error", "manage.poll_failed", { jobId: id, reason: (error as AppError).details?.reason ?? String(error) });
        return [id, { status: "failed", result: null, error: "job_status_poll_failed" }] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

/**
 * One seed job's status. Only terminal polls are logged: a web-search generation polls for minutes,
 * and logging every running tick buries the signal.
 */
export async function pollSeedJob(db: Db, input: { jobId: string; actor: HubActor }): Promise<JobStatus> {
  await requireHubRole(db, { actor: input.actor, podcastId: ANY_PODCAST });
  const status = await getJob(input.jobId);
  if (status.status === "failed") seedLog("error", "poll.failed", { jobId: input.jobId, error: status.error });
  else if (status.status === "succeeded") seedLog("info", "poll.succeeded", { jobId: input.jobId });
  return status;
}

export interface GenerateInput {
  sectionId: string;
  context: unknown;
  providerOverride?: string;
  actor: HubActor;
}

/**
 * Seed's generate: forwards the identifying context to ops-runner, which hydrates the prompt right
 * before the LLM call. Manage-only sections (no prompt) cannot generate.
 */
export async function submitGenerate(db: Db, input: GenerateInput): Promise<SubmitResult> {
  const section = getSeedSection(input.sectionId);
  if (!section?.promptKey) throw new AppError("invalid_input", { details: { reason: section ? "not_generatable" : "unknown_section", section_id: input.sectionId } });
  // A nomination needs a nominee identity, satisfied by profile_id OR x_handle.
  const context = parseSaveContext(input.context, sectionContextRequirements(input.sectionId));
  if (!context) throw missingContext(input.sectionId);
  const role = await requireHubRole(db, { actor: input.actor, podcastId: context.podcast_id ?? null });
  if (role === "manager" && section.scope === "speaker") throw new AppError("forbidden", { details: { reason: "out_of_scope" } });
  const guardrails = await getSeedingGuardrails(db);
  const out = await submitGeneration({
    promptKey: section.promptKey,
    context,
    providerOverride: input.providerOverride,
    // Non-prod debug mode: dummy data after a simulated delay (never in prod).
    ...(guardrails.opsRunnerSeedingDebug ? { debug: true } : {}),
  });
  // A deduped submit is also the signature of polling a stale job, so it logs at warn.
  seedLog(out.deduped ? "warn" : "info", "generate.submitted", {
    section_id: input.sectionId,
    promptKey: section.promptKey,
    context,
    providerOverride: input.providerOverride ?? null,
    debug: guardrails.opsRunnerSeedingDebug,
    jobId: out.jobId,
    deduped: out.deduped,
  });
  return out;
}

export interface ManageSaveInput {
  sectionId: string;
  context: unknown;
  queue?: unknown;
  /** Page_config bundle: `{ section_id, queue, postAsDlogos }` for every page_config-writing section, saved as one job. */
  sections?: unknown;
  pageConfig?: unknown;
  /** Page-heading override (with `hasCustomTitle`): null/string = clear/set. */
  customTitle?: string | null;
  hasCustomTitle?: boolean;
  postAsDlogos?: boolean;
  actor: HubActor;
}

/**
 * Manage's save (and Seed's review save): a content section's queue, a page_config save, or a
 * page_config BUNDLE (every page_config-writing section in one job, so the worker's
 * read-modify-write merges never race). Which one is the section id (data), not a mode.
 */
export async function submitManageSave(db: Db, input: ManageSaveInput): Promise<SaveJobResult> {
  // A bundle's requirements come from its sections' real ids (a speaker bundle needs profile_id).
  const bundleSectionIds =
    input.sectionId === PAGE_CONFIG_BUNDLE_SECTION_ID && Array.isArray(input.sections)
      ? (input.sections as { section_id?: unknown }[]).map((s) => (typeof s?.section_id === "string" ? s.section_id : undefined)).filter((id): id is string => !!id)
      : undefined;
  const context = parseSaveContext(input.context, sectionContextRequirements(input.sectionId, bundleSectionIds));
  if (!context) throw missingContext(input.sectionId);
  const role = await requireHubRole(db, { actor: input.actor, podcastId: context.podcast_id ?? null });
  const isManager = role === "manager";
  const scopePodcastId = isManager ? context.podcast_id : undefined;
  if (isManager && !scopePodcastId) throw new AppError("forbidden", { details: { reason: "out_of_scope" } });

  const guardrails = await getSeedingGuardrails(db);
  if (guardrails.adminManagementDisabled) {
    seedLog("warn", "save.disabled", { section_id: input.sectionId, environment: guardrails.environment });
    throw new AppError("admin_management_disabled");
  }
  const postAs = (flag: boolean | undefined) => (isManager ? false : flag);

  if (input.sectionId === "page_config") {
    // Only when the client sent one: a custom_title-only save must not clobber the layout.
    return runPageConfigSaveJob({
      context,
      ...(input.pageConfig !== undefined ? { pageConfig: input.pageConfig } : {}),
      customTitle: input.customTitle,
      hasCustomTitle: input.hasCustomTitle,
    });
  }
  // Saves record who did them; a wallet login has no Supabase user.
  if (!input.actor.userId) throw new AppError("sign_in", { details: { reason: "no_supabase_user" } });

  if (input.sectionId === PAGE_CONFIG_BUNDLE_SECTION_ID) {
    const sections = parseBundleSections(input.sections);
    if (!sections) throw new AppError("invalid_input", { details: { reason: "sections_required" } });
    return runPageConfigBundleSaveJob(db, {
      sections: sections.map((s) => ({ ...s, postAsDlogos: postAs(s.postAsDlogos) })),
      context,
      supabaseUserId: input.actor.userId,
      scopePodcastId,
    });
  }

  const queue = parseContentQueue(input.queue);
  if (!queue) throw new AppError("invalid_input", { details: { reason: "queue_required" } });
  const out = await runContentSaveJob(db, {
    sectionId: input.sectionId,
    queue,
    context,
    postAsDlogos: postAs(input.postAsDlogos),
    supabaseUserId: input.actor.userId,
    scopePodcastId,
  });
  seedLog(out.deduped ? "warn" : "info", "save.submitted", { section_id: input.sectionId, jobId: out.jobId, deduped: out.deduped ?? false, noop: out.noop ?? false });
  return out;
}
