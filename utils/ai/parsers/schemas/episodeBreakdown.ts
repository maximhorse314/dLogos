import { z } from 'zod';
import { filterToValidCategoryLabels } from '@/constants/categories';
import type { ParserSpec } from '../parseOutput';

// Tags on both insights and unansweredQuestions are filtered down to the
// canonical category registry (constants/categories.ts). Fabricated labels
// are silently dropped — the review component lets the admin re-pick any
// missing tag from a registry-backed combobox.
const Payload = z.object({
  insights: z.array(z.object({
    text: z.string().trim().min(1).max(2000),
    tags: z.array(z.string().trim().min(1).max(100))
      .default([])
      .transform((arr) => filterToValidCategoryLabels(arr)),
  })).min(1).max(15),
  unansweredQuestions: z.array(z.object({
    text: z.string().trim().min(1).max(1000),
    tags: z.array(z.string().trim().min(1).max(100))
      .default([])
      .transform((arr) => filterToValidCategoryLabels(arr)),
  })).min(1).max(15),
});

export const episodeBreakdownSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
};
