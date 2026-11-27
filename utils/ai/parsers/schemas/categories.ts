import { z } from 'zod';
import { filterToValidCategoryLabels } from '@/constants/categories';
import type { ParserSpec } from '../parseOutput';

// Categories + description for a podcast page.
//
// `categories` is filtered down to canonical labels from constants/categories.ts
// — fabricated labels from the LLM are silently dropped here so the rest of
// the row still saves cleanly. The review component shows chips + a registry-
// backed combobox, so the admin can re-add anything that got dropped.
const Payload = z.object({
  categories: z.array(z.string().trim().min(1).max(100))
    .min(1)
    .max(10)
    .transform((arr) => filterToValidCategoryLabels(arr)),
  description: z.string().trim().min(1).max(2000),
});

export const categoriesSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  // No transform — review component edits the whole object as a single row.
};
