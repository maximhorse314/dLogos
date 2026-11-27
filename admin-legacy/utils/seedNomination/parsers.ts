// utils/seedNomination/parsers.ts
//
// Each parser takes Claude's raw text, finds the first {...} JSON block, runs
// it through a Zod schema, and returns { items, warnings } — never throws.
// Malformed items become warnings so a partial response still saves useful rows.

import { z } from "zod";

function extractJson(text: string): any | null {
  // Scan for balanced top-level {...} blocks and return the LAST that parses.
  // A naive `\{[\s\S]*\}` regex grabs from the first '{' to the last '}', which
  // fails when the model emits prose with stray braces (or web-search reasoning)
  // before the actual answer. Brace-balance, string-aware.
  let lastValid: any | null = null;
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}") {
      if (depth === 0) continue;
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          lastValid = JSON.parse(text.slice(start, i + 1));
        } catch {
          // skip — keep scanning for a later balanced object that parses
        }
        start = -1;
      }
    }
  }
  return lastValid;
}

export type ParseResult<T> = { items: T[]; warnings: string[] };

// When the model refuses to generate (gambling content, real-person concerns,
// safety guardrails, etc.) it emits prose instead of JSON, or wraps an empty
// JSON array in explanatory prose. extractRefusalReason pulls out the first
// useful sentence so the admin sees *why* in the modal instead of the cryptic
// "No JSON object found" or "Array must contain at least 1 element(s)".
export function extractRefusalReason(rawText: string | undefined | null): string | null {
  if (!rawText) return null;
  const stripped = rawText
    .replace(/```[a-zA-Z]*\n[\s\S]*?\n```/g, "")
    .replace(/`[^`\n]*`/g, "")
    .trim();
  if (!stripped) return null;
  const paragraphs = stripped.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  for (const p of paragraphs) {
    if (p.startsWith("{") || p.startsWith("[")) continue;
    if (p.length < 20) continue;
    return p.length > 280 ? p.slice(0, 280).trimEnd() + "…" : p;
  }
  return null;
}

// Topics & Questions ---------------------------------------------------------
const TopicOrQuestion = z.object({
  title: z.string().trim().min(1).max(500),
  metaComment: z.string().trim().min(1).max(2000),
});

const TopicsQuestionsPayload = z.object({
  topics: z.array(TopicOrQuestion),
  questions: z.array(TopicOrQuestion),
});

export type SeededTopic = { title: string; description: string; type: "statement" | "question" };

export function parseTopicsQuestions(raw: string): ParseResult<SeededTopic> {
  const warnings: string[] = [];
  const json = extractJson(raw);
  if (!json) return { items: [], warnings: ["No JSON object found in model output"] };
  const parsed = TopicsQuestionsPayload.safeParse(json);
  if (!parsed.success) {
    return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  }
  const items: SeededTopic[] = [];
  for (const t of parsed.data.topics) {
    items.push({ title: t.title, description: t.metaComment, type: "statement" });
  }
  for (const q of parsed.data.questions) {
    if (!q.title.trim().endsWith("?")) {
      warnings.push(`Question dropped (no trailing '?'): ${q.title}`);
      continue;
    }
    items.push({ title: q.title, description: q.metaComment, type: "question" });
  }
  return { items, warnings };
}

// Seed comments --------------------------------------------------------------
const CommentRole = z.enum(["case_maker", "question_poser", "connector", "friendly_disagreement"]);
const SeededCommentSchema = z.object({
  role: CommentRole,
  content: z.string().trim().min(10).max(4000),
});
const SeedCommentsPayload = z.object({ comments: z.array(SeededCommentSchema).min(1).max(10) });

export type SeededComment = { content: string; role: z.infer<typeof CommentRole> };

export function parseSeedComments(raw: string): ParseResult<SeededComment> {
  const json = extractJson(raw);
  if (!json) return { items: [], warnings: ["No JSON object found"] };
  const parsed = SeedCommentsPayload.safeParse(json);
  if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  return { items: parsed.data.comments, warnings: [] };
}

// Updates --------------------------------------------------------------------
const UpdateSchema = z.object({
  title: z.string().max(200).default(""),
  content: z.string().trim().min(1).max(10_000),
});
const UpdatesPayload = z.object({ updates: z.array(UpdateSchema).min(1).max(5) });

export type SeededUpdate = z.infer<typeof UpdateSchema>;

export function parseUpdates(raw: string): ParseResult<SeededUpdate> {
  const json = extractJson(raw);
  if (!json) return { items: [], warnings: ["No JSON object found"] };
  const parsed = UpdatesPayload.safeParse(json);
  if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  return { items: parsed.data.updates, warnings: [] };
}

// Catalysts ------------------------------------------------------------------
const CatalystSchema = z.object({
  name: z.string().trim().min(1).max(200),
  descriptor: z.string().trim().max(100).default(""),
  social_url: z.string().trim().max(500).default(""),
  reason: z.string().trim().max(1000).default(""),
});
const CatalystsPayload = z.object({ catalysts: z.array(CatalystSchema).min(1).max(8) });

export type SeededCatalyst = z.infer<typeof CatalystSchema>;

export function parseCatalysts(raw: string): ParseResult<SeededCatalyst> {
  const json = extractJson(raw);
  if (!json) return { items: [], warnings: ["No JSON object found"] };
  const parsed = CatalystsPayload.safeParse(json);
  if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  return { items: parsed.data.catalysts, warnings: [] };
}

// Embedded media (X posts + YouTube clips) ----------------------------------
// Returned as a JSON ARRAY (not an object), matching the clips-highlights
// pattern Grok produces. Items missing platform are still kept — the apply
// step infers platform from the URL host if needed.
const EmbeddedMediaPlatform = z.enum(["x", "youtube"]);
const EmbeddedMediaItemSchema = z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().min(1).max(1000),
  platform: EmbeddedMediaPlatform.optional(),
});
const EmbeddedMediaPayload = z.array(EmbeddedMediaItemSchema).min(1).max(20);

export type SeededEmbeddedMedia = z.infer<typeof EmbeddedMediaItemSchema>;

export function parseEmbeddedMedia(raw: string): ParseResult<SeededEmbeddedMedia> {
  // Grok returns a top-level JSON array; extractJson scans for {...} blocks.
  // Try array-first by locating the first '['.
  const stripped = raw.replace(/```[a-zA-Z]*\n?/g, "").replace(/\n?```/g, "").trim();
  const firstBracket = stripped.indexOf("[");
  if (firstBracket === -1) return { items: [], warnings: ["No JSON array found"] };
  // Find balanced closing bracket
  let depth = 0;
  let end = -1;
  let inString = false;
  let escape = false;
  for (let i = firstBracket; i < stripped.length; i++) {
    const ch = stripped[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === "\\") escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end === -1) return { items: [], warnings: ["Unterminated JSON array"] };
  let json: unknown;
  try {
    json = JSON.parse(stripped.slice(firstBracket, end + 1));
  } catch (err) {
    return { items: [], warnings: [`JSON parse failed: ${err instanceof Error ? err.message : String(err)}`] };
  }
  const parsed = EmbeddedMediaPayload.safeParse(json);
  if (!parsed.success) return { items: [], warnings: [`Schema error: ${parsed.error.message}`] };
  return { items: parsed.data, warnings: [] };
}

// Apply-mode schemas ---------------------------------------------------------
// Validate rows that the modal POSTs back as edited content in mode=apply.
// Shape matches each parser's *output*, not Claude's quirky input shape.

export const ApplyTopicsQuestionsSchema = z.array(z.object({
  type: z.enum(["statement", "question"]),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().min(1).max(2000),
})).min(1).max(50);

export const ApplySeedCommentsSchema = z.array(z.object({
  role: CommentRole,
  content: z.string().trim().min(10).max(4000),
})).min(1).max(20);

export const ApplyUpdatesSchema = z.array(z.object({
  title: z.string().trim().max(200).default(""),
  content: z.string().trim().min(1).max(10_000),
})).min(1).max(20);

export const ApplyCatalystsSchema = z.array(z.object({
  name: z.string().trim().min(1).max(200),
  descriptor: z.string().trim().max(100).default(""),
  social_url: z.string().trim().max(500).default(""),
})).min(1).max(20);

export const ApplyWtmSchema = z.string().trim().min(1).max(10_000);

export const ApplyEmbeddedMediaSchema = z.array(z.object({
  url: z.string().trim().url().max(500),
  description: z.string().trim().min(1).max(1000),
  platform: z.enum(["x", "youtube"]).optional(),
})).min(1).max(20);
