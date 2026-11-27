import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// TODO(TD-003.T2.1): Unify with the single per-section row spec (see schemas/topic.ts post-refactor).
const Item = z.object({
  title: z.string().max(200).default(''),
  content: z.string().trim().min(1).max(10_000),
});
const Payload = z.object({ updates: z.array(Item).min(1).max(5) });

export const updatesSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  transform: (parsed) => (parsed as z.infer<typeof Payload>).updates,
};
