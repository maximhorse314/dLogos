// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/seed 404s. Its logic lives in services/admin submitSeedJob and pollSeedJob, called in process by the seed actions in app/_shared/admin/seedingActions.ts. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireHubAccess, ANY_PODCAST } from "@/lib/api/adminGate";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { getSeedSection } from "@/constants/seedSectionRegistry";
import { submitGeneration, getJob, OpsRunnerError } from "@/services/opsRunner";
import { runContentSaveJob, parseSaveContext, parseContentQueue, sectionContextRequirements, OutOfScopeError } from "@/services/admin/runSaveJob";
import { getSeedingGuardrails } from "@/services/appConfig";

interface SeedBody {
  action?: string;
  section_id?: string;
  context?: unknown;
  queue?: unknown;
  postAsDlogos?: boolean;
  providerOverride?: string;
}


// Structured debug logging for the seeding pipeline. The actual generation runs
// in ops-runner (its own logs), but this route owns hydration, attribution, the
// worker call, and status polling — so logging here is where you see WHY a seed
// failed end-to-end (bad hydration, ops-runner unreachable, a failed job's
// error). Server-side only (Vercel function logs); never logs secrets or row
// payloads, only shapes/ids/status.
function dlog(event: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ tag: "seed", event, ...fields }));
}
function dwarn(event: string, fields: Record<string, unknown>): void {
  console.warn(JSON.stringify({ tag: "seed", event, ...fields }));
}
function derr(event: string, fields: Record<string, unknown>): void {
  console.error(JSON.stringify({ tag: "seed", event, ...fields }));
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // This endpoint is POLLED: the modal fans out one status GET per section every
  // ~2.5s (plus generate/save submits), all on this single path. The default
  // 60-req/min/IP admin limit trips in ~20s under that fan-out, returning a 429
  // that surfaces in the UI as a bogus "Too many requests" on a seed that is
  // actually running fine. Size the limit for the poll volume (≤~7 sections ×
  // ~24 polls/min + submits + headroom). Admin-only (dLogos-email gated), so a
  // higher per-IP ceiling on a status-poll endpoint is acceptable.
  //
  // Podcast managers too, for their own podcast: a generate/save is checked
  // against its `context.podcast_id`; a status poll names only job ids
  // (unguessable, handed to whoever submitted them), so any manager may poll.
  const gate = await requireHubAccess(req, res, {
    podcastId: () => {
      if (req.method === "GET") return ANY_PODCAST;
      const raw = ((req.body as SeedBody | undefined)?.context as { podcast_id?: unknown } | undefined)?.podcast_id;
      return typeof raw === "string" && raw.trim() ? raw : null;
    },
    allowedMethods: ["GET", "POST"],
    rateLimit: { maxRequests: 600, windowMs: 60_000 },
  });
  if (!gate) return;
  const { serviceClient } = gate;
  const isManager = gate.role === "manager";
  // A speaker section edits a profile, which spans every podcast it appears on.
  if (isManager && req.method === "POST" && getSeedSection((req.body as SeedBody | undefined)?.section_id ?? "")?.scope === "speaker") {
    res.status(403).json(errorResponse("out_of_scope", "You can only change this podcast's pages."));
    return;
  }

  // CRITICAL: this endpoint is a live job-status poll (GET) plus generate/save
  // submits (POST) — its responses must NEVER be cached. A global next.config
  // header rule was blanket-applying `public, max-age=3600` to /api/* GETs, so the
  // browser replayed a stale "queued"/"running" body from its HTTP cache and the
  // modal polled forever without ever observing "succeeded". Declare no-store here
  // so the poll is always fresh regardless of any global header config.
  res.setHeader("Cache-Control", "no-store, must-revalidate");

  try {
    if (req.method === "GET") {
      // Batch status poll: GET ?jobIds=a,b,c — returns { [jobId]: { status, result, error } }.
      // A failed getJob for one id yields that id's error without failing the others.
      // Cap at 50 ids to bound server load.
      const jobIdsParam = (req.query.jobIds as string | undefined)?.trim();
      if (jobIdsParam) {
        const ids = jobIdsParam.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
        const entries = await Promise.all(
          ids.map(async (id) => {
            try {
              const s = await getJob(id);
              return [id, { status: s.status, result: s.result, error: s.error }] as const;
            } catch (e) {
              derr("poll.failed", { jobId: id, message: e instanceof Error ? e.message : String(e) });
              return [id, { status: "failed", result: null, error: "job_status_poll_failed" }] as const;
            }
          })
        );
        res.status(200).json(successResponse(Object.fromEntries(entries)));
        return;
      }

      // Single-id poll (back-compat): GET ?jobId=<id>
      const jobId = typeof req.query.jobId === "string" ? req.query.jobId.trim() : "";
      if (!jobId) {
        res.status(400).json(errorResponse("jobId is required"));
        return;
      }
      const status = await getJob(jobId);
      // Only log terminal polls. A web-search generation polls every ~1.5s for
      // minutes, so logging each running/queued tick floods the function logs and
      // buries the signal. A failed job logs the worker error (the cause); a
      // succeeded job logs once so the happy path is still traceable.
      if (status.status === "failed") {
        derr("poll.failed", { jobId, error: status.error });
      } else if (status.status === "succeeded") {
        dlog("poll.succeeded", { jobId });
      }
      res.status(200).json(successResponse(status));
      return;
    }

    const body = (req.body ?? {}) as SeedBody;

    if (body.action === "generate") {
      const section = getSeedSection(body.section_id ?? "");
      if (!section) {
        res.status(400).json(errorResponse(`Unknown section_id: ${body.section_id}`));
        return;
      }
      // Manage-only sections (e.g. page_layout) have no prompt and can't generate.
      if (!section.promptKey) {
        res.status(400).json(errorResponse(`Section is not generatable: ${body.section_id}`));
        return;
      }
      // Env-gated guardrail (no-op in production): a non-prod env may request
      // DEBUG generation (dummy data, no LLM cost). No seeding kill-switch —
      // debug already gives a zero-cost way to run seeding in non-prod.
      const guardrails = await getSeedingGuardrails(serviceClient);
      // Requirements come from the section's scope (podcast / nomination /
      // speaker) — see sectionContextRequirements. A nomination needs a nominee
      // identity, satisfied by profile_id OR x_handle, so an X-less nominee
      // (no handle, profile id only) is accepted.
      const context = parseSaveContext(body.context, sectionContextRequirements(body.section_id ?? ""));
      if (!context) {
        res.status(400).json(errorResponse("context is missing a required id (podcast_id, profile_id, or a nominee identity)"));
        return;
      }
      // Hydration now runs entirely inside ops-runner (campaigns/seeding/
      // hydrateVariables.ts), right before the LLM call — this route just forwards
      // the identifying context. See docs/features/seeding/playbook.md "Adding a new seeding section".
      const out = await submitGeneration({
        promptKey: section.promptKey,
        context,
        providerOverride: typeof body.providerOverride === "string" ? body.providerOverride : undefined,
        // Non-prod debug mode → dummy data after a simulated delay (never in prod).
        ...(guardrails.opsRunnerSeedingDebug ? { debug: true } : {}),
      });
      // A deduped submit attached to an existing active job instead of starting a
      // new one. Usually fine (a genuine in-flight duplicate), but it's also the
      // signature of polling a stale job, so flag it at warn for quick triage.
      (out.deduped ? dwarn : dlog)("generate.submitted", {
        section_id: body.section_id,
        promptKey: section.promptKey,
        context,
        providerOverride: body.providerOverride ?? null,
        debug: guardrails.opsRunnerSeedingDebug,
        jobId: out.jobId,
        deduped: out.deduped,
      });
      res.status(200).json(successResponse(out));
      return;
    }

    if (body.action === "save") {
      // Env-gated guardrail (no-op in production): a non-prod env may disable
      // admin-management writes entirely.
      const guardrails = await getSeedingGuardrails(serviceClient);
      if (guardrails.adminManagementDisabled) {
        dwarn("save.disabled", { section_id: body.section_id, environment: guardrails.environment });
        res
          .status(200)
          .json(
            errorResponse(
              "admin_management_disabled",
              "Admin management is turned off in this environment.",
            ),
          );
        return;
      }
      const context = parseSaveContext(body.context, sectionContextRequirements(body.section_id ?? ""));
      if (!context) {
        res.status(400).json(errorResponse("context is missing a required id (podcast_id, profile_id, or a nominee identity)"));
        return;
      }
      const { supabaseUserId } = await getDeepAuthUserIds(req);
      if (!supabaseUserId) {
        res.status(401).json(errorResponse("Authentication required"));
        return;
      }
      const queue = parseContentQueue(body.queue);
      if (!queue) {
        res.status(400).json(errorResponse("queue is required"));
        return;
      }
      try {
        const out = await runContentSaveJob({
          serviceClient,
          sectionId: body.section_id ?? "",
          queue,
          context,
          // A manager's rows are theirs: scoped to their podcast, never posted as dLogos.
          postAsDlogos: isManager ? false : body.postAsDlogos,
          supabaseUserId,
          scopePodcastId: isManager ? context.podcast_id : undefined,
        });
        (out.deduped ? dwarn : dlog)("save.submitted", {
          section_id: body.section_id,
          postAsDlogos: body.postAsDlogos ?? null,
          jobId: out.jobId,
          deduped: out.deduped ?? false,
          noop: out.noop ?? false,
        });
        res.status(200).json(successResponse(out));
      } catch (err) {
        if (err instanceof OpsRunnerError) throw err; // let the outer handler map to 502
        if (err instanceof OutOfScopeError) {
          res.status(403).json(errorResponse("out_of_scope", "You can only change this podcast's pages."));
          return;
        }
        derr("save.invalid", { section_id: body.section_id, message: err instanceof Error ? err.message : String(err) });
        res.status(400).json(errorResponse("save_invalid", "Couldn't save your changes. Please check the data and try again."));
      }
      return;
    }

    res.status(400).json(errorResponse("Unknown or missing action (expected 'generate' or 'save')"));
  } catch (err) {
    if (err instanceof OpsRunnerError) {
      derr("ops_runner.error", { status: err.status ?? null, message: err.message });
      res.status(502).json(errorResponse("ops_runner_unavailable", "The seeding service is unavailable. Please try again."));
    } else {
      derr("unexpected.error", { message: err instanceof Error ? err.message : String(err) });
      res.status(500).json(errorResponse("internal_error", "Something went wrong. Please try again."));
    }
  }
}
