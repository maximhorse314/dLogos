// DEPRECATED (architecture v2, 2026-10-15), retired 2026-10-15: unserved; /api/v2/admin/manage 404s. Its logic lives in services/admin submitManageSave and pollManageJobs, called in process by the manage actions in app/_shared/admin/seedingActions.ts. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireHubAccess, ANY_PODCAST } from "@/lib/api/adminGate";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { getJob, OpsRunnerError } from "@/services/opsRunner";
import {
  runContentSaveJob,
  runPageConfigSaveJob,
  runPageConfigBundleSaveJob,
  parseSaveContext,
  parseContentQueue,
  parseBundleSections,
  sectionContextRequirements,
  OutOfScopeError,
} from "@/services/admin/runSaveJob";
import { PAGE_CONFIG_BUNDLE_SECTION_ID } from "@/constants/seedSectionRegistry";
import { getSeedingGuardrails } from "@/services/appConfig";
import { SaveRejectedError } from "@/utils/admin/saveRejectedError";

interface ManageBody {
  action?: string;
  section_id?: string;
  context?: unknown;
  queue?: unknown;
  // Page_config bundle: an array of { section_id, queue, postAsDlogos } for every
  // page_config-writing section, saved together as one job.
  sections?: unknown;
  pageConfig?: unknown;
  // Page-heading override; included in the page_config save when the admin edits
  // it. `undefined` (key absent) = unchanged; null/string = set/clear.
  custom_title?: string | null;
  postAsDlogos?: boolean;
}

/**
 * The podcast a manager's grant is checked against: the save's own
 * `context.podcast_id` (a speaker-only save has none, so a manager is refused).
 * The status poll names only job ids — unguessable, handed to whoever submitted
 * them — so any manager may poll.
 */
function requestPodcastId(req: NextApiRequest): string | null | typeof ANY_PODCAST {
  if (req.method === "GET") return ANY_PODCAST;
  const raw = ((req.body as ManageBody | undefined)?.context as { podcast_id?: unknown } | undefined)?.podcast_id;
  return typeof raw === "string" && raw.trim() ? raw : null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireHubAccess(req, res, {
    podcastId: () => requestPodcastId(req),
    allowedMethods: ["GET", "POST"],
    rateLimit: { maxRequests: 600, windowMs: 60_000 },
  });
  if (!gate) return;
  const { serviceClient } = gate;
  // A manager's writes stay inside their podcast (checked per row before submit),
  // and are credited to them — never posted as the dLogos account.
  const isManager = gate.role === "manager";

  // CRITICAL: this endpoint is a live job-status poll (GET) plus save submits
  // (POST) — responses must NEVER be cached. See the same comment in seed.ts.
  res.setHeader("Cache-Control", "no-store, must-revalidate");

  if (req.method === "GET") {
    // Batch status poll. The client sends REPEATED params (jobIds=a&jobIds=b),
    // which Next parses as a string[] — older code did `(x as string).trim()`,
    // which threw on the array and 500'd the whole poll for any multi-section
    // save (single-section sent one string and worked). Accept array, comma
    // string, or single. Cap at 50 ids to bound server load.
    const rawJobIds = req.query.jobIds;
    const ids = (
      Array.isArray(rawJobIds)
        ? rawJobIds
        : typeof rawJobIds === "string"
          ? rawJobIds.split(",")
          : []
    )
      .map((s) => String(s).trim())
      .filter(Boolean)
      .slice(0, 50);
    if (ids.length > 0) {
      const entries = await Promise.all(
        ids.map(async (id) => {
          try {
            const s = await getJob(id);
            return [id, { status: s.status, result: s.result, error: s.error }] as const;
          } catch (e) {
            console.error("[admin/manage] job status poll failed", e);
            return [
              id,
              {
                status: "failed",
                result: null,
                error: "job_status_poll_failed",
              },
            ] as const;
          }
        }),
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
    // Guard getJob — an unwrapped throw here would bubble to a platform 500
    // (FUNCTION_INVOCATION_FAILED) which the client can't parse, leaving the
    // poll stuck. Return a structured error instead.
    try {
      res.status(200).json(successResponse(await getJob(jobId)));
    } catch (e) {
      console.error("[admin/manage] job status poll failed", e);
      res
        .status(502)
        .json(errorResponse("job_status_poll_failed", "Couldn't check the job status. Please try again."));
    }
    return;
  }

  // POST: save (content queue OR page_config)
  const body = (req.body ?? {}) as ManageBody;
  if (body.action !== "save") {
    res.status(400).json(errorResponse(`Unsupported action: ${body.action}`));
    return;
  }
  // Env-gated guardrail (no-op in production): a non-prod env may disable
  // admin-management writes entirely, so we never call ops-runner.
  const guardrails = await getSeedingGuardrails(serviceClient);
  if (guardrails.adminManagementDisabled) {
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
  // Requirements come from the section's scope — see sectionContextRequirements.
  //
  // For a page_config BUNDLE save, peek at the bundled sections' real ids so the
  // requirements reflect the bundle's actual surface (podcast vs speaker) instead
  // of assuming podcast — a speaker bundle (e.g. speaker_page_layout) needs
  // profile_id, not podcast_id, and assuming podcast would 400 every speaker
  // page-layout save.
  const bundleSectionIds =
    body.section_id === PAGE_CONFIG_BUNDLE_SECTION_ID && Array.isArray(body.sections)
      ? (body.sections as { section_id?: unknown }[])
          .map((s) => (typeof s?.section_id === "string" ? s.section_id : undefined))
          .filter((id): id is string => !!id)
      : undefined;
  const context = parseSaveContext(
    body.context,
    sectionContextRequirements(body.section_id ?? "", bundleSectionIds),
  );
  if (!context) {
    res.status(400).json(errorResponse("context is missing a required id (podcast_id, profile_id, or a nominee identity)"));
    return;
  }
  const scopePodcastId = isManager ? context.podcast_id : undefined;
  if (isManager && !scopePodcastId) {
    res.status(403).json(errorResponse("out_of_scope", "You can only change this podcast's pages."));
    return;
  }
  const postAs = (flag: boolean | undefined) => (isManager ? false : flag);

  try {
    if (body.section_id === "page_config") {
      const hasCustomTitle = Object.prototype.hasOwnProperty.call(body, "custom_title");
      const out = await runPageConfigSaveJob({
        context,
        // Only forward page_config when the client actually sent one (a custom_title-only
        // save omits it, so we don't clobber the existing layout).
        ...(body.pageConfig !== undefined ? { pageConfig: body.pageConfig } : {}),
        customTitle: body.custom_title,
        hasCustomTitle,
      });
      res.status(200).json(successResponse(out));
      return;
    }

    // Page_config bundle path — all page_config-writing sections in ONE job so the
    // worker's sequential read-modify-write merges never race. Requires deep auth
    // (attribution is resolved per section, same as the content path).
    if (body.section_id === PAGE_CONFIG_BUNDLE_SECTION_ID) {
      const { supabaseUserId } = await getDeepAuthUserIds(req);
      if (!supabaseUserId) {
        res.status(401).json(errorResponse("Authentication required"));
        return;
      }
      const sections = parseBundleSections(body.sections);
      if (!sections) {
        res.status(400).json(errorResponse("sections is required"));
        return;
      }
      const out = await runPageConfigBundleSaveJob({
        serviceClient,
        sections: sections.map((s) => ({ ...s, postAsDlogos: postAs(s.postAsDlogos) })),
        context,
        supabaseUserId,
        scopePodcastId,
      });
      res.status(200).json(successResponse(out));
      return;
    }

    // Content section queue path — requires deep auth for attribution.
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
    const out = await runContentSaveJob({
      serviceClient,
      sectionId: body.section_id ?? "",
      queue,
      context,
      postAsDlogos: postAs(body.postAsDlogos),
      supabaseUserId,
      scopePodcastId,
    });
    res.status(200).json(successResponse(out));
  } catch (err) {
    if (err instanceof SaveRejectedError) {
      // The edit itself is refused (e.g. over the featured-episode cap) — say why.
      res.status(400).json(errorResponse(err.code, err.userMessage));
      return;
    }
    console.error("[admin/manage] save failed", err);
    if (err instanceof OutOfScopeError) {
      res.status(403).json(errorResponse("out_of_scope", "You can only change this podcast's pages."));
    } else if (err instanceof OpsRunnerError) {
      res.status(502).json(errorResponse("ops_runner_unavailable", "The save service is unavailable. Please try again."));
    } else {
      res.status(400).json(errorResponse("save_failed", "Couldn't save your changes. Please try again."));
    }
  }
}
