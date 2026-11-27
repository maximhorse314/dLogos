import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// TODO(TD-003.T2.1): Unify with the single per-section row spec (see schemas/topic.ts post-refactor).
const Item = z.object({
  name: z.string().trim().min(1).max(200),
  comment: z.string().trim().min(1).max(1000),  // REQUIRED — the "why this catalyst" rationale
  descriptor: z.string().trim().max(100).default(''),
  social_url: z.string().trim().max(500).default(''),
  image_url: z.string().trim().max(500).default(''),
});
const Payload = z.object({ catalysts: z.array(Item).min(1).max(8) });

export const catalystsSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  transform: (parsed) => (parsed as z.infer<typeof Payload>).catalysts,
};
