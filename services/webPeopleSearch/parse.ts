import { z } from "zod";
import type { WebPerson, WebPersonPlatform } from "./types";
import { personKey } from "./personKey";

const PLATFORMS: [WebPersonPlatform, ...WebPersonPlatform[]] = [
  "x", "linkedin", "instagram", "wikipedia", "wikidata",
  "github", "youtube", "website", "other",
];

const ProfileSchema = z.object({
  platform: z.enum(PLATFORMS).catch("other"),
  url: z.string().url().max(2000),
  handle: z.string().max(100).optional(),
});

const PersonSchema = z.object({
  name: z.string().min(1).max(200),
  headline: z.string().max(300).catch(""),
  image_url: z.string().url().max(2000).optional(),
  profiles: z.array(ProfileSchema).max(8).catch([]),
});

const MAX_PEOPLE = 5;

/** Extract the first balanced top-level {...} block, string-aware. */
function firstBalancedObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Find the JSON payload in raw LLM text. With the web_search tool enabled the
 *  model interleaves prose text blocks before the final answer, so the JSON is
 *  usually embedded mid-text (typically fenced) rather than being the whole
 *  response. Try: whole text (fence-stripped) → first fenced block anywhere →
 *  first balanced {...} block. */
function extractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const candidates: string[] = [
    trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""),
  ];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  const braced = firstBalancedObject(trimmed);
  if (braced) candidates.push(braced);
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next extraction strategy
    }
  }
  return null;
}

/** Coerce raw LLM text into a clean WebPerson[] — extract the embedded JSON,
 *  validate per-person (invalid people are dropped, not fatal), dedupe by
 *  personKey. */
export function parseLlmPeople(text: string): WebPerson[] {
  const raw = extractJson(text);
  if (raw === null) return [];
  const arr = (raw as { people?: unknown[] })?.people;
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: WebPerson[] = [];
  for (const item of arr) {
    const parsed = PersonSchema.safeParse(item);
    if (!parsed.success) continue;
    const key = personKey(parsed.data);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(parsed.data);
    if (out.length === MAX_PEOPLE) break;
  }
  return out;
}
