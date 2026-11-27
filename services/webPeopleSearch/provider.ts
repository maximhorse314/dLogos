import OpenAI from "openai";
import { createClaudeCompletion } from "@/utils/claudeClient";
import type { WebPerson, WebSearchCallMeta, WebSearchProvider } from "./types";
import { parseLlmPeople } from "./parse";
import { AppError } from "@/lib/errors";

const HAIKU_MODEL = "claude-haiku-4-5-20251001";
const OPENAI_MODEL = "gpt-5.4-nano";
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const SYSTEM_PROMPT = `You are a research assistant for a podcast discovery platform. Given a user query (a person's name, possibly prefixed with @ for an X/Twitter handle), use web search to identify 1-5 real people who best match.

For each person, return:
- name: their full real name
- headline: a 4-8 word disambiguator (role + notable affiliation). Examples:
    "CEO of OpenAI"
    "AI researcher, co-founder of Google Brain"
    "Senior engineer at Stripe, ex-Meta"
    "Indie writer, Substack 'Slow Boring'"
  Do NOT restate the name. Do NOT use full sentences. Just the identifying snippet.
- image_url: a direct https URL to a headshot/profile photo you confidently verified belongs to this person. STRONGLY prefer hotlink-friendly sources, in this order:
    1. Their X/Twitter profile image on pbs.twimg.com (check the actual profile)
    2. The person's personal or organizational website headshot
    3. Wikipedia thumbnail (upload.wikimedia.org) — LAST RESORT, as it is frequently rate-limited
  Must end in a common image extension (.jpg/.jpeg/.png/.webp) OR come from pbs.twimg.com. Omit if you are not confident.
- profiles: array of verified social/reference profiles with { platform, url, handle? }

Supported platforms: "x" (Twitter/X), "linkedin", "instagram", "wikipedia", "wikidata", "github", "youtube", "website", "other".

Rules:
- Only include profiles you are confident belong to this specific person. Skip uncertain links.
- Prefer authoritative sources (Wikipedia, Wikidata, personal site, verified X) over secondary ones.
- A real person with a thin web presence is STILL a valid result. If you are confident the person exists and matches the query, include them with whatever you did verify — even a single personal website or GitHub profile, and even with no image. Omit unverified fields (image_url, handles), never the person.
- Return {"people": []} ONLY when you cannot identify any real person matching the query at all.
- If the query clearly refers to a single well-known person (e.g. "Sam Altman"), return just that person — do not pad with unrelated namesakes.
- If genuinely ambiguous, return up to 5 candidates ordered by prominence, each with a headline crisp enough to tell them apart at a glance.
- Return at most 5 profiles per person.
- "handle" (without @) for x/instagram/github/youtube; omit for wikipedia/wikidata/linkedin/website.

Output ONLY a JSON object matching this shape, with no markdown fences, no prose, no commentary:

{"people": [{"name": "...", "headline": "...", "image_url": "https://...", "profiles": [{"platform": "x", "url": "https://x.com/...", "handle": "..."}]}]}

If you cannot confidently identify anyone, return {"people": []}.`; // VERBATIM from PR #1599 web-people.ts:91-119

/** Deliberately short. Anything longer -- notably a description of the output
 *  shape -- stops the model calling google_search at all (see the gemini branch
 *  below). It asks for prose; call 2 turns that prose into our JSON. */
const RESEARCH_SYSTEM_PROMPT = `You research real people using Google Search.
Search first, then report what you found.
For each person: their full name, a short role/affiliation, and the URLs you verified (X, LinkedIn, Instagram, Wikipedia, Wikidata, GitHub, YouTube, personal site) plus a headshot URL.
Only report what the search results support.`;

interface GeminiCallResult {
  text: string;
  searchQueries: number;
  tokensIn: number;
  tokensOut: number;
}

/**
 * Which Google surface serves the gemini provider. Agent Platform (the
 * aiplatform API, formerly Vertex AI) wins whenever its key is set; the AI
 * Studio key is the fallback for an environment that has not moved yet.
 *
 * Moved 2026-09-23: the AI Studio key ran on prepaid credits, and once those
 * were depleted every search answered HTTP 402, which the route reports as a
 * failed search and the pickers showed as "nobody found". Same model, same
 * request body (verified against the live endpoint, snake_case accepted), so
 * the two-call shape below is unchanged; only the host and the key differ.
 */
function geminiEndpoint(): { url: string; key: string } | null {
  if (process.env.GOOGLE_AGENT_PLATFORM_API_KEY) {
    return {
      url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${GEMINI_MODEL}:generateContent`,
      key: process.env.GOOGLE_AGENT_PLATFORM_API_KEY,
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      key: process.env.GEMINI_API_KEY,
    };
  }
  return null;
}

/** One Gemini generateContent call. Returns the provider-reported usage so the
 *  caller can log what was actually billed instead of estimating it. */
async function geminiCall(
  endpoint: { url: string; key: string },
  opts: {
    system: string;
    user: string;
    grounded: boolean;
    timeoutMs: number;
  },
): Promise<GeminiCallResult> {
  const res = await fetch(
    endpoint.url,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": endpoint.key,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts: [{ text: opts.user }] }],
        ...(opts.grounded ? { tools: [{ google_search: {} }] } : {}),
        generationConfig: { maxOutputTokens: 4096 },
      }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    },
  );
  if (!res.ok) {
    // Status only - never forward the provider body to our callers/logs.
    throw new Error(`Gemini web-people search failed: HTTP ${res.status}`);
  }
  const body = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
      groundingMetadata?: { webSearchQueries?: string[] };
    }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const candidate = body.candidates?.[0];
  return {
    text: (candidate?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
    searchQueries: candidate?.groundingMetadata?.webSearchQueries?.length ?? 0,
    tokensIn: body.usageMetadata?.promptTokenCount ?? 0,
    tokensOut: body.usageMetadata?.candidatesTokenCount ?? 0,
  };
}

export async function callProvider(
  q: string,
  provider: WebSearchProvider,
): Promise<{ people: WebPerson[]; llmMs: number; meta: WebSearchCallMeta }> {
  const t0 = Date.now();
  let text: string;
  // Neither the OpenAI nor the Anthropic branch surfaces its billable search
  // count through the helpers they use, so those stay null rather than 0 --
  // "not reported" must not read as "did not search". Plumb them when either
  // becomes the default again.
  let meta: WebSearchCallMeta;
  if (provider === "openai") {
    if (!process.env.OPENAI_API_KEY) throw new AppError("web_people_search_not_configured", { details: { key: "OPENAI_API_KEY" } });
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    // `web_search_preview` + `reasoning.effort` are valid at runtime but not yet
    // in the installed openai typings; cast the params at the call boundary.
    const response = await client.responses.create({
      model: OPENAI_MODEL,
      instructions: SYSTEM_PROMPT,
      input: `Query: ${q}`,
      tools: [{ type: "web_search_preview" }],
      max_output_tokens: 2048,
      reasoning: { effort: "low" },
    } as Parameters<typeof client.responses.create>[0]);
    text = (response as { output_text?: string }).output_text ?? "";
    meta = { model: OPENAI_MODEL, searchQueries: null, tokensIn: null, tokensOut: null };
  } else if (provider === "gemini") {
    const endpoint = geminiEndpoint();
    if (!endpoint) throw new AppError("web_people_search_not_configured", { details: { key: "GOOGLE_AGENT_PLATFORM_API_KEY" } });
    // TWO CALLS ON PURPOSE. Grounding and a heavy output spec cannot coexist in
    // one request: measured 2026-08-18, a call carrying the full people-shape
    // specification issues ZERO google_search queries, while the same key and
    // model with a short prompt searches immediately. The spec is what
    // suppresses the tool, and moving it to the user turn does not help -- so
    // for a year this "web search" answered from training data alone, which is
    // silently wrong for anyone who became notable after the cutoff.
    //
    // Call 1 researches with almost no instructions (searches). Call 2 formats
    // call 1's notes with NO tools. Timeouts split the same 45s budget the
    // single call used, so the route's maxDuration 60 still holds.
    const research = await geminiCall(endpoint, {
      system: RESEARCH_SYSTEM_PROMPT,
      user: `Query: ${q}`,
      grounded: true,
      timeoutMs: 25_000,
    });
    const formatted = await geminiCall(endpoint, {
      system: SYSTEM_PROMPT,
      user: `Query: ${q}\n\nResearch notes from web search:\n${research.text}`,
      grounded: false,
      timeoutMs: 20_000,
    });
    text = formatted.text;
    meta = {
      model: GEMINI_MODEL,
      searchQueries: research.searchQueries,
      tokensIn: research.tokensIn + formatted.tokensIn,
      tokensOut: research.tokensOut + formatted.tokensOut,
    };
  } else {
    if (!process.env.ANTHROPIC_API_KEY) throw new AppError("web_people_search_not_configured", { details: { key: "ANTHROPIC_API_KEY" } });
    const result = await createClaudeCompletion({
      model: HAIKU_MODEL,
      system: SYSTEM_PROMPT,
      user: `Query: ${q}`,
      webSearch: true,
      maxTokens: 2048,
    });
    text = result.text;
    meta = { model: HAIKU_MODEL, searchQueries: null, tokensIn: null, tokensOut: null };
  }
  return { people: parseLlmPeople(text), llmMs: Date.now() - t0, meta };
}
