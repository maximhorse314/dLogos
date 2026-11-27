import { z } from 'zod';
import type { ParserSpec } from '../parseOutput';

const Item = z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().min(1).max(1000),
});

export const deepDivesSpec: ParserSpec = {
  kind: 'array',
  schema: Item,
};
