import { z } from "zod";

/**
 * Where a fan came from, as carried to the moment they act (lib/attribution.ts).
 *
 * The bounds are the contract between the browser and the server: the client truncates
 * to them before sending, and the server re-checks with this schema and DROPS a record
 * that fails rather than refusing the request it rides on. It is reporting data, so it
 * may never be the reason a vote or a pledge does not go through.
 */
export const ATTRIBUTION_LIMITS = {
  ref: 64,
  utm: 100,
  referrerHost: 253,
  landingPath: 300,
} as const;

export const AttributionSchema = z.object({
  ref: z.string().min(1).max(ATTRIBUTION_LIMITS.ref).optional(),
  utm_source: z.string().min(1).max(ATTRIBUTION_LIMITS.utm).optional(),
  utm_medium: z.string().min(1).max(ATTRIBUTION_LIMITS.utm).optional(),
  utm_campaign: z.string().min(1).max(ATTRIBUTION_LIMITS.utm).optional(),
  /** Host of the outside site the fan arrived from, recorded only when the link carried no tags. */
  referrer_host: z.string().min(1).max(ATTRIBUTION_LIMITS.referrerHost).optional(),
  /** Path only, never the query: a query string can carry an email or a token. */
  landing_path: z.string().min(1).max(ATTRIBUTION_LIMITS.landingPath),
  captured_at: z.string().datetime(),
});

export type Attribution = z.infer<typeof AttributionSchema>;
