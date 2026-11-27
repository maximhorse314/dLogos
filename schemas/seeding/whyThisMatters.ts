import { z } from "zod";

// Output of the nomination "why this matters" seeding section.
// One concise rationale plus optional supporting sources.
// One supporting source. Exported so the review component can validate each
// source row individually (per-field errors) against the same shape.
export const WhyThisMattersSourceSchema = z.object({
  title: z.string().min(1),
  url: z.string().url(),
});
export type WhyThisMattersSource = z.infer<typeof WhyThisMattersSourceSchema>;

export const WhyThisMattersSchema = z.object({
  why_this_matters: z.string().min(1),
  sources: z.array(WhyThisMattersSourceSchema).default([]),
});

export type WhyThisMatters = z.infer<typeof WhyThisMattersSchema>;

// Review/manage-flow validation: same as WhyThisMattersSchema but drops
// soft-deleted sources (rows the admin removed but can still restore) before
// validating — they aren't written and shouldn't block the save.
export const WhyThisMattersReviewSchema = z.preprocess((v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as { sources?: unknown };
    if (Array.isArray(o.sources)) {
      return { ...o, sources: o.sources.filter((s) => !(s as { _deleted?: boolean })?._deleted) };
    }
  }
  return v;
}, WhyThisMattersSchema);
