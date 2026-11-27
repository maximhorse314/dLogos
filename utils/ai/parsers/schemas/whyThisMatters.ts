import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// Strict JSON contract: { why_this_matters: string, sources: [{title, url}] }.
// Extra fields are stripped; the body is required, sources may be empty.
const WhyThisMattersSchema = z.object({
  why_this_matters: z.string().trim().min(1).max(50_000),
  sources: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        url: z.string().trim().url().max(2000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const whyThisMattersSpec: ParserSpec = {
  kind: 'object',
  schema: WhyThisMattersSchema,
  // Wrap in single-element array so the rest of the pipeline treats it like
  // every other section (drafts state is always an array of items).
  transform: (parsed) => [parsed],
};
