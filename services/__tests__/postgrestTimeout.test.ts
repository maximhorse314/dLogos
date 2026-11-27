/**
 * @jest-environment node
 */
import { createClient } from "@supabase/supabase-js";
import { POSTGREST_TIMEOUT_MS, withPostgrestTimeout } from "@/services/backendAuthService";

/**
 * A stalled PostgREST read is cut at the deadline and answers as `{ error }`, so the loader
 * above it takes its own fallback instead of holding the page (services/backendAuthService.ts).
 */

const realFetch = global.fetch;
const calls: { url: string; init?: RequestInit }[] = [];

/** A host that never answers, until the request's signal aborts. */
function stalledFetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  calls.push({ url: String(url), init });
  return new Promise((_, reject) => {
    const signal = init?.signal;
    if (!signal) return;
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason));
  });
}

function stalledClient(ms: number) {
  return createClient("https://example.supabase.co", "anon-key", {
    global: { fetch: withPostgrestTimeout(ms) },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

beforeEach(() => {
  calls.length = 0;
  global.fetch = jest.fn(stalledFetch) as unknown as typeof fetch;
});

afterAll(() => {
  global.fetch = realFetch;
});

describe("withPostgrestTimeout", () => {
  it("is about three seconds", () => {
    expect(POSTGREST_TIMEOUT_MS).toBe(3000);
  });

  it("answers a stalled table read with an error at the deadline", async () => {
    const started = Date.now();
    const { data, error } = await stalledClient(50).from("podcasts").select("id").eq("slug", "x").maybeSingle();
    expect(data).toBeNull();
    expect(error?.message).toMatch(/TimeoutError/);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("answers a stalled RPC with an error at the deadline", async () => {
    const { error } = await stalledClient(50).rpc("get_nomination_counts_v2", { p_podcast_id: "p" });
    expect(error?.message).toMatch(/TimeoutError/);
  });

  it("keeps the caller's own signal", async () => {
    const controller = new AbortController();
    const pending = stalledClient(60_000).from("podcasts").select("id").abortSignal(controller.signal);
    controller.abort();
    const { error } = await pending;
    expect(error?.message).toMatch(/AbortError/);
  });

  it("leaves Storage and Auth requests uncapped", async () => {
    const answered = new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return answered.clone();
    }) as unknown as typeof fetch;
    const timed = withPostgrestTimeout(50);
    await timed("https://example.supabase.co/storage/v1/object/bucket/a.png", { method: "POST" });
    await timed("https://example.supabase.co/auth/v1/user", {});
    await timed("https://example.supabase.co/rest/v1/podcasts?select=id", {});
    expect(calls.map((c) => Boolean(c.init?.signal))).toEqual([false, false, true]);
  });

  it("puts no deadline on a deploy's prerender (next build)", async () => {
    global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;
    const phase = process.env.NEXT_PHASE;
    process.env.NEXT_PHASE = "phase-production-build";
    try {
      await withPostgrestTimeout(50)("https://example.supabase.co/rest/v1/podcasts?select=id", {});
    } finally {
      process.env.NEXT_PHASE = phase;
      if (phase === undefined) delete process.env.NEXT_PHASE;
    }
    expect(calls.map((c) => Boolean(c.init?.signal))).toEqual([false]);
  });
});
