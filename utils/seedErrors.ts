// Admin-facing classification of ops-runner errors (seeding AND management).
//
// One taxonomy, one helper. Both the seeding modal and the manage modal are
// ADMIN-only, so it's fine to point at the real cause — but we never dump raw
// secrets/stack traces into the user-facing line. Callers pass the envelope's
// user `message` and developer `detail`; we map the common, actionable failures
// to one short, friendly sentence (sonner) while the raw detail stays behind the
// Copy button (`seedErrorClipboardText`).

export type OpsErrorCode =
  | "OVER_LIMIT"
  | "INCOMPLETE"
  | "NOT_PERMITTED"
  | "OUT_OF_CREDITS"
  | "RATE_LIMIT"
  | "INVALID_LLM"
  | "NO_RESULTS"
  | "CONFLICT"
  | "TIMEOUT"
  | "SERVER_ERROR"
  | "UNREACHABLE"
  | "UNKNOWN";

// Ordered most-specific-first; the first matching entry wins. Each `message` is
// flow-neutral so it reads correctly for both generation and save failures.
const TAXONOMY: { code: OpsErrorCode; test: RegExp; message: string }[] = [
  // Saves the manage route refuses on their merits (SaveRejectedError codes).
  {
    code: "OVER_LIMIT",
    test: /featured_episode_limit_exceeded/,
    message: "That’s more featured episodes than a podcast can have — remove one and save again.",
  },
  {
    code: "INCOMPLETE",
    test: /featured_(?:episode|breakdown)_invalid/,
    message: "Some fields are incomplete — fix the highlighted ones and save again.",
  },
  {
    code: "NOT_PERMITTED",
    test: /unauthorized|forbidden|\b401\b|\b403\b|not permitted|permission denied|access denied|invalid[_ ]?api[_ ]?key|authentication failed|invalid token/i,
    message: "Not permitted — you don’t have access (or a provider key is invalid).",
  },
  {
    code: "OUT_OF_CREDITS",
    test: /insufficient[_ ]?quota|out of credits|credit balance|credits? (?:too low|exhausted|depleted)|billing|exceeded your current quota|payment required|\b402\b/i,
    message: "The AI provider is out of credits — top up the account to continue.",
  },
  {
    code: "RATE_LIMIT",
    test: /rate.?limit|too many requests|\b429\b/i,
    message: "The AI provider is busy right now — please try again shortly.",
  },
  {
    code: "INVALID_LLM",
    test: /structured output|failed to produce valid|schema (?:validation|mismatch)|did not match the (?:schema|expected)|json parse error|could not parse/i,
    message: "The AI’s response didn’t match the expected format — try regenerating.",
  },
  {
    code: "NO_RESULTS",
    test: /no results|no matches|nothing found|empty result|0 results|returned no /i,
    message: "No results found — nothing to add for this section.",
  },
  {
    code: "CONFLICT",
    test: /duplicate key|unique constraint|already exists|violates .*constraint/i,
    message: "That already exists, so it couldn’t be saved again.",
  },
  {
    code: "TIMEOUT",
    test: /timed out|timeout|etimedout/i,
    message: "It timed out — please try again.",
  },
  {
    // The backend ran but errored internally (a bug to escalate) — 500s, crashes.
    code: "SERVER_ERROR",
    test: /\b500\b|internal( server)? error|websocket|realtime|node\.js \d+ detected|is not a function|cannot read (?:propert|)/i,
    message: "The service hit an internal error — please contact an engineer (use Copy for details).",
  },
  {
    // Couldn't reach the service / answered wrong / isn't set up (connectivity/config).
    code: "UNREACHABLE",
    test: /not configured|OPS_RUNNER_URL|WORKER_API_KEY|\b404\b|not found|\b50[23]\b|unavailable|bad gateway|request failed|econnrefused|fetch failed|network|non-json|unexpected response|invalid response|no data|empty response/i,
    message: "Can’t reach the service — try again, or contact an engineer if it persists.",
  },
];

const UNKNOWN_MESSAGE =
  "Something went wrong — try again, or contact an engineer if it persists.";

/**
 * Classify an ops-runner failure into a stable code + a short, friendly,
 * non-technical line for a sonner toast. Matches against BOTH the user `message`
 * and the developer `detail` so signatures buried in either are caught.
 */
export function classifyOpsError(
  message?: string | null,
  detail?: string | null,
): { code: OpsErrorCode; message: string } {
  const hay = `${message ?? ""} ${detail ?? ""}`;
  for (const entry of TAXONOMY) {
    if (entry.test.test(hay)) return { code: entry.code, message: entry.message };
  }
  return { code: "UNKNOWN", message: UNKNOWN_MESSAGE };
}

/**
 * The friendly, user-facing line for a failure — no HTTP codes / stack traces /
 * internal names, but it points at where the problem is and what to do. The
 * concrete detail stays behind the Copy button (`seedErrorClipboardText`).
 */
export function describeOpsError(message?: string | null, detail?: string | null): string {
  return classifyOpsError(message, detail).message;
}

/** Back-compat alias — the seeding flow imports this name. */
export const describeSeedError = describeOpsError;

/** Full multi-line payload for the Copy button — everything an admin might paste into a bug report. */
export function seedErrorClipboardText(label: string, message?: string | null, detail?: string | null): string {
  return [label, message, detail].map((s) => (s ?? "").trim()).filter(Boolean).join("\n");
}
