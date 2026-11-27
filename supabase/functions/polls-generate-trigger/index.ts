import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * pg_cron cannot hold a secret, so it cannot call ops-runner directly.
 *
 * The first version of the polls scheduler tried to, reading the worker URL and
 * API key out of `app_configs` — two rows that have never existed in any
 * environment, so the schedule has never once fired. It also would have put a
 * service credential in a table, which is worse than the problem it solved.
 *
 * This is the shape every other scheduled job in this repo already uses: SQL
 * posts to a function on `<project_id>.supabase.co`, and the function is where
 * the credential lives (a Supabase function secret, which is a real secret
 * store). The SQL side needs nothing but `app_configs.project_id`, which is set
 * everywhere.
 *
 * Deploy needs two secrets on the project:
 *   supabase secrets set OPS_RUNNER_URL=... WORKER_API_KEY=...
 * Without them this returns 503 and says so, rather than posting nowhere.
 */

interface TriggerBody {
  /** Passed through so a manual invoke can ask for a specific size. */
  count?: number;
  requestedBy?: string;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json(405, { success: false, error: "method_not_allowed", message: "POST only.", data: null });
  }

  const baseUrl = Deno.env.get("OPS_RUNNER_URL");
  const apiKey = Deno.env.get("WORKER_API_KEY");
  if (!baseUrl || !apiKey) {
    // Loud rather than silent: a scheduler that quietly does nothing is how the
    // first version went unnoticed.
    console.error("[polls-generate-trigger] OPS_RUNNER_URL or WORKER_API_KEY is not set");
    return json(503, {
      success: false,
      error: "ops_runner_not_configured",
      message: "Poll generation is not configured on this project.",
      data: null,
    });
  }

  let body: TriggerBody = {};
  try {
    body = (await req.json()) as TriggerBody;
  } catch {
    // An empty body is fine; the worker falls back to its configured run size.
  }

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/jobs/polls-generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({
        count: body.count,
        requestedBy: body.requestedBy ?? "schedule",
      }),
    });

    const text = await res.text();
    if (!res.ok) {
      console.error(`[polls-generate-trigger] ops-runner ${res.status}: ${text.slice(0, 300)}`);
      return json(502, {
        success: false,
        error: "ops_runner_rejected",
        message: "The generator refused the run.",
        data: { status: res.status },
      });
    }

    console.log(`[polls-generate-trigger] queued: ${text.slice(0, 200)}`);
    return json(200, {
      success: true,
      error: null,
      message: "Poll generation queued.",
      data: { status: res.status },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[polls-generate-trigger] failed:", detail);
    return json(500, {
      success: false,
      error: "trigger_failed",
      message: "Couldn't reach the generator.",
      data: null,
    });
  }
});

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
