import { log } from "../../log";
import { errorMessage } from "../../errorMessage";
import type { GenerateFn, Middleware } from "./types";

// Compose middlewares so the first in the array is the outermost wrapper.
export function withMiddleware(base: GenerateFn, middlewares: Middleware[]): GenerateFn {
  return middlewares.reduceRight((next, mw) => mw(next), base);
}

// Attaches elapsed_ms to the returned result (non-breaking extra field).
export const withTiming: Middleware = (next) => async (req) => {
  const start = process.hrtime.bigint();
  const result = await next(req);
  const elapsed_ms = Number(process.hrtime.bigint() - start) / 1e6;
  return Object.assign({}, result, { elapsed_ms });
};

export const withLogging: Middleware = (next) => async (req) => {
  try {
    const result = await next(req);
    log.info("llm.generate ok", {
      model: req.model ?? null,
      tokens_in: result.usage.tokens_in,
      tokens_out: result.usage.tokens_out,
    });
    return result;
  } catch (err) {
    log.error("llm.generate failed", {
      model: req.model ?? null,
      message: errorMessage(err),
    });
    throw err;
  }
};
