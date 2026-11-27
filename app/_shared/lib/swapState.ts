import { z } from "zod";

/**
 * A swap's state as `SwapRegion` (or a viewer part) sends it: a JSON object string of at most
 * 2 KB. Anything else fails `guard`'s schema (`invalid_input`), and the render action answers
 * null (no swap). Each action still parses and clamps the values it reads (actions.md §3).
 */
export const SwapState = z
  .string()
  .max(2000)
  .transform((raw, ctx): Record<string, unknown> => {
    try {
      const value: unknown = JSON.parse(raw);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Not JSON: the issue below.
    }
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "not a state object" });
    return z.NEVER;
  });

/** A section swap's rate limit per IP (`<ip>:<key>`): generous, a fan clicks through tabs and pages. */
export const SWAP_MAX = 120;
