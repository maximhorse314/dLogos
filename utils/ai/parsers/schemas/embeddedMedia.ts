import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// TODO(TD-003.T2.1): Unify with the single per-section row spec (see schemas/topic.ts post-refactor).
const Item = z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().min(1).max(1000),
});

export const embeddedMediaSpec: ParserSpec = {
  kind: 'array',
  schema: Item,
};
