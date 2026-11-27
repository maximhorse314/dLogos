import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

// TODO(TD-003.T2.1): Unify with the single per-section row spec (see schemas/topic.ts post-refactor).
const Item = z.object({
  title: z.string().trim().min(1).max(500),
  metaComment: z.string().trim().min(1).max(2000),
});
const Payload = z.object({
  topics: z.array(Item),
  questions: z.array(Item),
});

export const topicsQuestionsSpec: ParserSpec = {
  kind: 'object',
  schema: Payload,
  transform: (parsed) => {
    const p = parsed as z.infer<typeof Payload>;
    const out: Array<{ type: 'statement' | 'question'; title: string; description: string }> = [];
    for (const t of p.topics) out.push({ type: 'statement', title: t.title, description: t.metaComment });
    for (const q of p.questions) {
      if (!q.title.trim().endsWith('?')) continue;
      out.push({ type: 'question', title: q.title, description: q.metaComment });
    }
    return out;
  },
};
