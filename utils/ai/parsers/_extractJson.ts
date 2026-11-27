// Brace-balanced, string-aware JSON extractors. Used by parseOutput when the
// model emits JSON inside prose.

export function extractJsonObject(text: string): unknown | null {
  let lastValid: unknown | null = null;
  let depth = 0;
  let start = -1;
  let inString = false;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      if (depth === 0) continue;
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          lastValid = JSON.parse(text.slice(start, i + 1));
        } catch { /* keep scanning */ }
        start = -1;
      }
    }
  }
  return lastValid;
}

export function extractJsonArray(text: string): unknown | null {
  const stripped = text.replace(/```[a-zA-Z]*\n?/g, '').replace(/\n?```/g, '').trim();
  const firstBracket = stripped.indexOf('[');
  if (firstBracket === -1) return null;
  let depth = 0;
  let end = -1;
  let inString = false;
  let escape = false;
  for (let i = firstBracket; i < stripped.length; i++) {
    const ch = stripped[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end === -1) return null;
  try {
    return JSON.parse(stripped.slice(firstBracket, end + 1));
  } catch {
    return null;
  }
}

export function extractRefusalReason(rawText: string | undefined | null): string | null {
  if (!rawText) return null;
  const stripped = rawText
    .replace(/```[a-zA-Z]*\n[\s\S]*?\n```/g, '')
    .replace(/`[^`\n]*`/g, '')
    .trim();
  if (!stripped) return null;
  const paragraphs = stripped.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  for (const p of paragraphs) {
    if (p.startsWith('{') || p.startsWith('[')) continue;
    if (p.length < 20) continue;
    return p.length > 280 ? p.slice(0, 280).trimEnd() + '…' : p;
  }
  return null;
}
