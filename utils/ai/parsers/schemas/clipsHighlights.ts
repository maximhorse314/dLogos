import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

const Item = z.object({
  url: z.string().trim().url().max(500),
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1).max(1000),
});

export const clipsHighlightsSpec: ParserSpec = {
  kind: 'array',
  schema: Item,
};
