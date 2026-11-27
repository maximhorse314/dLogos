// A fetch wrapper that aborts a request once it outlives `timeoutMs`. Wired into
// the Supabase client (services/supabase.ts) so a status write or query can never
// hang indefinitely — an unbounded await on the DB is what lets a background job
// sit forever holding its queue slot (and the client poll it forever). On
// timeout the underlying request is aborted and the promise rejects, which the
// caller's retry/terminal-write path then handles.
export function makeTimeoutFetch(timeoutMs: number, baseFetch: typeof fetch = fetch): typeof fetch {
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // If the caller passed their own signal, honor it too by forwarding aborts.
    const callerSignal = init?.signal ?? undefined;
    if (callerSignal) {
      if (callerSignal.aborted) controller.abort();
      else callerSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
    return Promise.resolve(baseFetch(input, { ...init, signal: controller.signal })).finally(() =>
      clearTimeout(timer),
    );
  }) as typeof fetch;
}
