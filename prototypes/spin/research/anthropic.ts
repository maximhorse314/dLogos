// A frozen copy (2026-10-16) of the HTTP-to-production research module the offline pool builder runs; the app's Spin research is services/spin/research (no HTTP, service map X8).
/**
 * One research call: Claude with the web search tool, returning the final text.
 *
 * Called with plain fetch rather than the SDK so the local build script and the
 * admin hub's Server Action (services/spin/generate.ts) run identical code (the app pins an older SDK than the worker,
 * whose types lag the tool). The tool shape is the worker's, allowed_callers
 * included: without it the API rejects the tool on some models (see g38).
 *
 * Haiku, not Sonnet: a 10-person lane must finish inside the generate route's
 * 300s ceiling, and Sonnet 5.5's always-on thinking eats into it.
 */
import { CLAUDE_FAST_MODEL } from "../../../constants/aiModels";

export const RESEARCH_MODEL = CLAUDE_FAST_MODEL;
const WEB_SEARCH_TOOL = { type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] };
const MAX_CONTINUATIONS = 4;

export interface ResearchUsage {
  inputTokens: number;
  outputTokens: number;
  searches: number;
}

export interface ResearchCallResult {
  text: string;
  usage: ResearchUsage;
  /** Why the model stopped. "max_tokens" means the answer was cut off. */
  stopReason: string;
}

interface ContentBlock {
  type: string;
  text?: string;
}

interface MessagesResponse {
  content?: ContentBlock[];
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number; server_tool_use?: { web_search_requests?: number } };
  error?: { type?: string; message?: string };
}

/** The code a call fails with when the Anthropic account has no credit left. */
export const OUT_OF_CREDIT = "out_of_credit";

export class ResearchCallError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
  }
}

/** Waits before the retries of one request: a dropped connection or an overloaded API usually clears in seconds. */
const RETRY_DELAYS_MS = [2000, 6000];
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 529]);

/** One POST, retried on a dropped connection or an overloaded API. A 4xx answer is final. */
async function postWithRetry(doFetch: typeof fetch, init: RequestInit, sleep: (ms: number) => Promise<void>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= RETRY_DELAYS_MS.length;
    try {
      const res = await doFetch("https://api.anthropic.com/v1/messages", init);
      if (last || !RETRYABLE_STATUS.has(res.status)) return res;
    } catch (e) {
      if (last || (init.signal as AbortSignal | undefined)?.aborted) throw new ResearchCallError("network", "The research request did not come back.");
    }
    await sleep(RETRY_DELAYS_MS[attempt]);
  }
}

export async function callResearch(opts: {
  apiKey: string;
  system: string;
  user: string;
  /** Web searches allowed. 0 means no tools at all (the writing stage). */
  maxSearches?: number;
  maxTokens?: number;
  model?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** For tests: how to wait between retries. */
  sleep?: (ms: number) => Promise<void>;
}): Promise<ResearchCallResult> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const doFetch = opts.fetchImpl ?? fetch;
  const searches = opts.maxSearches ?? 6;
  const messages: Array<{ role: "user" | "assistant"; content: unknown }> = [{ role: "user", content: opts.user }];
  const usage: ResearchUsage = { inputTokens: 0, outputTokens: 0, searches: 0 };
  // Text from EVERY response: a paused turn resumes where it stopped, so the answer can span responses.
  const texts: string[] = [];
  let stopReason = "";

  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
    const res = await postWithRetry(doFetch, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": opts.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: opts.model ?? RESEARCH_MODEL,
        max_tokens: opts.maxTokens ?? 16000,
        system: opts.system,
        messages,
        ...(searches > 0 ? { tools: [{ ...WEB_SEARCH_TOOL, max_uses: searches }] } : {}),
      }),
      signal: opts.signal,
    }, sleep);
    const body = (await res.json().catch(() => ({}))) as MessagesResponse;
    if (!res.ok) {
      // Never echo the request (it carries the key); the API's own error type is safe to keep.
      // Out of credit is its own code: every later call would fail the same way, so callers stop rather than retry.
      if (/credit balance|billing/i.test(body.error?.message ?? "")) throw new ResearchCallError(OUT_OF_CREDIT, "The research account is out of credit.");
      throw new ResearchCallError(body.error?.type ?? `http_${res.status}`, body.error?.message?.slice(0, 200) ?? `HTTP ${res.status}`);
    }
    usage.inputTokens += body.usage?.input_tokens ?? 0;
    usage.outputTokens += body.usage?.output_tokens ?? 0;
    usage.searches += body.usage?.server_tool_use?.web_search_requests ?? 0;
    for (const b of body.content ?? []) if (b.type === "text" && typeof b.text === "string") texts.push(b.text);
    stopReason = body.stop_reason ?? "";
    // A long search can pause the turn: hand the partial turn back and let it continue.
    if (body.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: body.content ?? [] });
  }

  return { text: texts.join(""), usage, stopReason };
}

/** The JSON object in a reply: the last ```json fence, else the outermost braces. Null when there is none. */
export function extractJson(text: string): unknown {
  const fences = Array.from(text.matchAll(/```json\s*([\s\S]*?)```/g));
  const candidates = fences.length > 0 ? [fences[fences.length - 1][1]] : [];
  const first = text.indexOf("{");
  const lastBrace = text.lastIndexOf("}");
  if (first !== -1 && lastBrace > first) candidates.push(text.slice(first, lastBrace + 1));
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      // try the next shape
    }
  }
  return null;
}
