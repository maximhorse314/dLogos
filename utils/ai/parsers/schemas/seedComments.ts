import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

const Role = z.enum(['case_maker', 'question_poser', 'connector', 'friendly_disagreement']);
// TODO(TD-003.T2.1): Unify with the single per-section row spec (see schemas/topic.ts post-refactor).
const Item = z.object({ role: Role, content: z.string().trim().min(10).max(4000) });
const Payload = z.object({ comments: z.array(Item).min(1).max(10) });

export const seedCommentsSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  transform: (parsed) => (parsed as z.infer<typeof Payload>).comments,
};
