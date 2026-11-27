/**
 * Run best-effort work off the response path. On Vercel, `waitUntil` keeps the
 * function alive until the promise settles; elsewhere we let it float. Rejections
 * are always swallowed (logged) so they can never surface.
 */
export function runInBackground(promise: Promise<unknown>): void {
  const safe = promise.catch((err) => {
    console.error("[opsRunner] background task failed", err);
  });
  try {
    const { waitUntil } = require("@vercel/functions");
    waitUntil(safe);
  } catch {
    void safe;
  }
}
