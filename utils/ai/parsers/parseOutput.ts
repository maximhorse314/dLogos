// utils/ai/parsers/parseOutput.ts
//
// Generic parser: runs ParserSpec against raw model output. Three kinds:
// - text: passthrough single-string with trim + length check
// - object: brace-balanced JSON extract → Zod schema validate
// - array:  array-balanced JSON extract → z.array(schema) validate
//
// Optional `transform` callback reshapes the validated payload into the rows
// the save target expects (e.g. topics_questions merges topics+questions).

import { z, type ZodTypeAny } from 'zod';
import { extractJsonObject, extractJsonArray } from './_extractJson';

export type ParserSpec =
  | { kind: 'text'; maxLength?: number }
  | { kind: 'object'; schema: ZodTypeAny; transform?: (parsed: unknown) => unknown[] }
  | { kind: 'array';  schema: ZodTypeAny; transform?: (parsed: unknown) => unknown[] };

export type ParseResult = { items: unknown[]; warnings: string[] };

export function parseOutput(raw: string, spec: ParserSpec): ParseResult {
  if (spec.kind === 'text') {
    const content = (raw ?? '').trim();
    if (!content) return { items: [], warnings: ['Empty content'] };
    if (spec.maxLength != null && content.length > spec.maxLength) {
      return { items: [], warnings: [`Content exceeds ${spec.maxLength} chars`] };
    }
    return { items: [{ content }], warnings: [] };
  }

  if (spec.kind === 'object') {
    const obj = extractJsonObject(raw);
    if (obj == null) {
      return { items: [], warnings: [diagnoseExtractionFailure(raw, 'object')] };
    }
    const parsed = spec.schema.safeParse(obj);
    if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
    if (spec.transform) return { items: spec.transform(parsed.data), warnings: [] };
    return { items: [parsed.data], warnings: [] };
  }

  // kind === 'array'
  const arr = extractJsonArray(raw);
  if (arr == null) {
    return { items: [], warnings: [diagnoseExtractionFailure(raw, 'array')] };
  }
  const parsed = z.array(spec.schema).safeParse(arr);
  if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  if (spec.transform) return { items: spec.transform(parsed.data), warnings: [] };
  return { items: parsed.data as unknown[], warnings: [] };
}

// When the brace/bracket-balanced extractor returns null, distinguish "no
// JSON delimiters at all" from "delimiters present but JSON.parse rejected
// the slice". For the latter, surface the underlying JSON.parse error so the
// admin can see exactly where the LLM produced malformed JSON (e.g.
// unescaped quotes inside a string value).
function diagnoseExtractionFailure(raw: string, kind: 'object' | 'array'): string {
  const trimmed = raw.trim();
  const open = kind === 'object' ? '{' : '[';
  const close = kind === 'object' ? '}' : ']';
  const firstOpen = trimmed.indexOf(open);
  const lastClose = trimmed.lastIndexOf(close);
  if (firstOpen === -1 || lastClose === -1 || lastClose < firstOpen) {
    return kind === 'object'
      ? 'No JSON object found in model output'
      : 'No JSON array found in model output';
  }
  const slice = trimmed.slice(firstOpen, lastClose + 1);
  try {
    JSON.parse(slice);
    return kind === 'object'
      ? 'No JSON object found in model output'
      : 'No JSON array found in model output';
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return `JSON parse failed: ${msg}`;
  }
}
