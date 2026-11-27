import "jsr:@supabase/functions-js/edge-runtime.d.ts";

/**
 * pg_cron cannot hold a secret, so it cannot call the app directly.
 *
 * Same shape as polls-generate-trigger: SQL posts here addressed only by
 * `app_configs.project_id`, and this function is where the credentials live
 * (Supabase function secrets, a real secret store). The target is the NEXT APP,
 * not ops-runner, because the sync leg is app code — the RSS parser cannot move
 * into a shared contract file — and the app route then hands the video-resolve
 * leg to ops-runner itself.
 *
 * Deploy needs two secrets on the project:
 *   supabase secrets set APP_BASE_URL=... WORKER_API_KEY=...
 * Without them this returns 503 and says so, rather than posting nowhere.
 */

interface TriggerBody {
  /** Shows synced per call; passed through so a manual invoke can widen it. */
  limit?: number;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json(405, { success: false, error: "method_not_allowed", message: "POST only.", data: null });
  }

  const baseUrl = Deno.env.get("APP_BASE_URL");
  const apiKey = Deno.env.get("WORKER_API_KEY");
  if (!baseUrl || !apiKey) {
    // Loud rather than silent: a scheduler that quietly does nothing is how the
    // first polls scheduler went unnoticed for weeks.
    console.error("[episode-video-sweep-trigger] APP_BASE_URL or WORKER_API_KEY is not set");
    return json(503, {
      success: false,
      error: "sweep_not_configured",
      message: "The episode video sweep is not configured on this project.",
      data: null,
    });
  }

  let body: TriggerBody = {};
  try {
    body = (await req.json()) as TriggerBody;
  } catch {
    // An empty body is fine; the route falls back to its own default limit.
  }

  try {
    const res = await fetch(
      `${baseUrl.replace(/\/$/, "")}/api/v2/admin/episodes/sync-watched`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify({ limit: body.limit }),
      },
    );
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      console.error("[episode-video-sweep-trigger] sweep call failed", res.status, payload);
      return json(502, {
        success: false,
        error: "sweep_call_failed",
        message: `The app answered ${res.status}.`,
        data: payload,
      });
    }
    return json(200, { success: true, error: null, message: "Sweep dispatched.", data: payload?.data ?? null });
  } catch (err) {
    console.error("[episode-video-sweep-trigger] fetch threw", err);
    return json(502, {
      success: false,
      error: "sweep_unreachable",
      message: "Could not reach the app.",
      data: null,
    });
  }
});

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
