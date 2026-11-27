import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * pg_cron cannot hold a secret, so it cannot call ops-runner directly.
 *
 * This is the same bridge `polls-generate-trigger` uses: SQL posts to a function
 * on `<project_id>.supabase.co`, and the function is where the credential lives
 * (a Supabase function secret, a real secret store — not a table row).
 *
 * TWO SCHEDULES SHARE IT, and the body says which:
 *
 *   { eventIds: [...] }   -> POST /jobs/milestone-post       (dispatch_milestone_events,
 *                            `supabase/migrations/20260820100003_milestone_detection.sql`,
 *                            every 5 minutes)
 *   { reconcile: true }   -> POST /jobs/milestone-reconcile  (dispatch_milestone_reconcile,
 *                            `…/20260820100005_milestone_reconcile_cron.sql`, every 30
 *                            minutes)
 *
 * One function rather than two because the only thing either one does is hold the
 * credential and forward — a second copy would be a second place to set the same
 * two secrets, and a project where only one of them was set would half-work.
 *
 * The post path carries IDS, not payloads: the worker re-reads each event from the
 * DB before rendering, so nothing can go stale between the claim and the post. The
 * reconcile path carries nothing at all — the sweep decides its own work from
 * `milestone_posts.status`, and the job is registered at concurrency 1 under a
 * single dedupe key, so overlapping wake-ups collapse into the one in flight.
 *
 * Deploy needs two secrets on the project:
 *   supabase secrets set OPS_RUNNER_URL=... WORKER_API_KEY=...
 * Without them this returns 503 and says so, rather than posting nowhere.
 */

interface DispatchBody {
  eventIds?: unknown;
  reconcile?: unknown;
  requestedBy?: string;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json(405, { success: false, error: "method_not_allowed", message: "POST only.", data: null });
  }

  const baseUrl = Deno.env.get("OPS_RUNNER_URL");
  const apiKey = Deno.env.get("WORKER_API_KEY");
  if (!baseUrl || !apiKey) {
    // Loud rather than silent: a bridge that quietly does nothing is how the
    // polls scheduler went unnoticed for a release cycle (see its own header).
    console.error("[milestone-dispatch] OPS_RUNNER_URL or WORKER_API_KEY is not set");
    return json(503, {
      success: false,
      error: "ops_runner_not_configured",
      message: "Milestone dispatch is not configured.",
      data: null,
    });
  }

  let body: DispatchBody;
  try {
    body = (await req.json()) as DispatchBody;
  } catch {
    return json(400, {
      success: false,
      error: "invalid_body",
      message: "Request body must be JSON.",
      data: null,
    });
  }

  const requestedBy = body.requestedBy ?? "schedule";

  // `reconcile` is checked FIRST and matched STRICTLY against `true`, so a caller
  // that sends both (or a truthy string) resolves to one route deterministically
  // instead of depending on which validation happened to run first.
  if (body.reconcile === true) {
    return await forward(
      baseUrl,
      apiKey,
      "/jobs/milestone-reconcile",
      { requestedBy },
      "Milestone reconcile queued.",
      "The reconcile sweep refused the request.",
    );
  }

  const eventIds = body.eventIds;
  if (!Array.isArray(eventIds) || eventIds.length === 0 || !eventIds.every((id) => typeof id === "string")) {
    return json(400, {
      success: false,
      error: "invalid_event_ids",
      message: "eventIds must be a non-empty array of ids, or reconcile must be true.",
      data: null,
    });
  }

  return await forward(
    baseUrl,
    apiKey,
    "/jobs/milestone-post",
    { eventIds, requestedBy },
    "Milestone posts queued.",
    "The poster refused the batch.",
  );
});

/** The half both routes share: authenticate, forward, and report what ops-runner said. */
async function forward(
  baseUrl: string,
  apiKey: string,
  path: string,
  payload: Record<string, unknown>,
  okMessage: string,
  rejectMessage: string,
): Promise<Response> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify(payload),
    });

    const text = await res.text();
    if (!res.ok) {
      console.error(`[milestone-dispatch] ops-runner ${path} ${res.status}: ${text.slice(0, 300)}`);
      return json(502, {
        success: false,
        error: "ops_runner_rejected",
        message: rejectMessage,
        data: { status: res.status },
      });
    }

    console.log(`[milestone-dispatch] ${path} queued: ${text.slice(0, 200)}`);
    return json(200, {
      success: true,
      error: null,
      message: okMessage,
      data: { status: res.status },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error(`[milestone-dispatch] ${path} failed:`, detail);
    return json(502, {
      success: false,
      error: "dispatch_failed",
      message: "Couldn't reach the poster.",
      data: null,
    });
  }
}

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
