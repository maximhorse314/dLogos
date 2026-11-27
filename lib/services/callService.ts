import { getDb, type Db } from "@/db/client";
import { ERRORS, isAppError, isFrameworkSignal, reportError, toAppError, type AppError } from "@/lib/errors";

/**
 * HOW EVERY CALLER RUNS A SERVICE (docs/playbooks/services.md §5, actions.md §2): Server Actions,
 * SSR loaders and kept routes alike.
 *
 * 1. Injects `db` and runs the service.
 * 2. A throw becomes an `AppError`; an unexpected one (not an `AppError`) is reported here, so no
 *    call site can forget it. Next's own errors pass through untouched (`isFrameworkSignal`: no
 *    `next` import here, so ops-runner runs this under plain Node).
 * 3. `effects(outcome)` runs on success and on failure: analytics, side effects (in `after()`),
 *    case-specific logging, the client's projection and the user message. It never holds business
 *    logic. If it throws, that is reported and the defaults stand: a completed write never turns
 *    into a failure.
 * 4. Success returns `{ data, message }`; failure rethrows the `AppError`, now carrying the user
 *    message and marked `handled`, for the boundary's `toEnvelope` / `toResponse` (or a loader's
 *    `degrade()`).
 */

export type Outcome<O> = { ok: true; data: O } | { ok: false; error: AppError };
export type Reply<R> = { data?: R; message?: string };

export async function callService<I, O, R = O>(
  service: (db: Db, input: I) => Promise<O>,
  input: I,
  effects?: (outcome: Outcome<O>) => Reply<R> | Promise<Reply<R>>,
): Promise<{ data: R; message?: string }> {
  let outcome: Outcome<O>;
  try {
    outcome = { ok: true, data: await service(await getDb(), input) };
  } catch (thrown) {
    if (isFrameworkSignal(thrown)) throw thrown;
    if (!isAppError(thrown)) reportError(thrown, { where: `service ${service.name || "anonymous"}` });
    outcome = { ok: false, error: toAppError(thrown) };
  }

  let reply: Reply<R> = {};
  if (effects) {
    try {
      reply = await effects(outcome);
    } catch (thrown) {
      if (isFrameworkSignal(thrown)) throw thrown;
      reportError(thrown, { where: `effects of ${service.name || "anonymous"}` });
    }
  }

  if (outcome.ok) return { data: reply.data !== undefined ? reply.data : (outcome.data as unknown as R), message: reply.message };
  const error = outcome.error;
  error.userMessage = reply.message ?? error.userMessage ?? ERRORS[error.code].message;
  error.handled = true;
  throw error;
}
