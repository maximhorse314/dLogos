//
// Pure parser for the JSON paste produced by Claude per the prompt in
// PasteFromClaudeModal. Forgiving about wrapping fences and stray preamble;
// strict about the JSON structure once isolated.

export interface ParsedClaudePaste {
  whyThisMatters: string;
  sources: { title: string; url: string }[];
  error?: string;
}

export function parseClaudePaste(input: string): ParsedClaudePaste {
  let s = input.trim();

  // Strip optional code-fence wrapper, e.g. ```json ... ``` or ``` ... ```
  s = s.replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```\s*$/, "$1").trim();

  // Try to extract JSON from between { and }
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");

  let jsonStr: string;
  let hasExplicitBraces = false;

  if (first >= 0 && last > first) {
    // We found both braces, extract that range
    jsonStr = s.slice(first, last + 1);
    hasExplicitBraces = true;
  } else if (first >= 0) {
    // We found an opening brace but no closing one; still try to parse the fragment
    // This will fail with "Invalid JSON", which is what we want
    jsonStr = s.slice(first);
    hasExplicitBraces = true;
  } else {
    // No opening brace found; try the entire string
    jsonStr = s;
    hasExplicitBraces = false;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (e) {
    // If we found a brace but parsing failed, it's Invalid JSON.
    // If we found no brace and parsing failed, it's "Couldn't find".
    const msg = hasExplicitBraces
      ? `Invalid JSON: ${(e as Error).message}`
      : "Couldn't find a JSON object in the paste.";
    return {
      whyThisMatters: "",
      sources: [],
      error: msg,
    };
  }

  const obj = parsed as { why_this_matters?: unknown; sources?: unknown };
  const wtm =
    typeof obj.why_this_matters === "string" ? obj.why_this_matters.trim() : "";
  if (!wtm) {
    return {
      whyThisMatters: "",
      sources: [],
      error: "JSON missing non-empty `why_this_matters` string.",
    };
  }

  const rawSources = Array.isArray(obj.sources) ? obj.sources : [];
  const sources = rawSources
    .map((src) => src as { title?: unknown; url?: unknown })
    .filter(
      (src) =>
        typeof src.title === "string" &&
        typeof src.url === "string" &&
        /^https?:\/\//.test(src.url),
    )
    .map((src) => ({
      title: (src.title as string).trim(),
      url: (src.url as string).trim(),
    }));

  return { whyThisMatters: wtm, sources };
}
