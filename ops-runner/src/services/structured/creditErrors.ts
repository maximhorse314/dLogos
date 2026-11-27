// Recognises "the AI provider has no credits / quota / billing left" errors so
// generation can FAIL FAST with a clear message instead of burning retries (or
// surfacing a raw SDK string). A zero-credit failure is not transient — retrying
// only wastes time and, where partial credit remains, money.
const CREDIT_ERROR_PATTERNS = [
  /insufficient[_ ]?(credits?|quota|funds|balance)/i,
  /out of credits?/i,
  /credit balance/i,
  /\bquota\b/i,
  /billing/i,
  /payment required/i,
];

export function isOutOfCreditsError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; statusCode?: number; message?: unknown };
  // HTTP 402 Payment Required is the canonical out-of-credits status.
  if (e.status === 402 || e.statusCode === 402) return true;
  const message = typeof e.message === "string" ? e.message : "";
  return CREDIT_ERROR_PATTERNS.some((re) => re.test(message));
}

// User-facing message for a confirmed out-of-credits failure.
export const OUT_OF_CREDITS_MESSAGE =
  "AI generation stopped: the provider is out of credits or quota. Top up the provider's balance and try again.";
