/**
 * A minimal fake Supabase client for read-service tests. Every builder method
 * chains and records its call; awaiting the builder (or `.single()` /
 * `.maybeSingle()`) resolves to the next queued result for that table. An rpc
 * resolves to the result registered under its name.
 */
export type FakeResult = { data?: unknown; error?: unknown; count?: number | null };

export interface FakeCall {
  table: string;
  calls: Array<[string, unknown[]]>;
}

export function fakeSupabase(opts: {
  tables?: Record<string, FakeResult | FakeResult[]>;
  rpcs?: Record<string, FakeResult>;
}) {
  const queues = new Map<string, FakeResult[]>();
  for (const [table, result] of Object.entries(opts.tables ?? {})) {
    queues.set(table, Array.isArray(result) ? [...result] : [result]);
  }
  const recorded: FakeCall[] = [];

  const from = jest.fn((table: string) => {
    const queue = queues.get(table) ?? [];
    const result = (queue.length > 1 ? queue.shift() : queue[0]) ?? { data: null, error: null };
    const call: FakeCall = { table, calls: [] };
    recorded.push(call);
    const settle = () => Promise.resolve({ data: null, error: null, count: null, ...result });
    const builder: any = new Proxy(
      {},
      {
        get(_target, prop: string) {
          if (prop === "then") return (resolve: any, reject: any) => settle().then(resolve, reject);
          if (prop === "single" || prop === "maybeSingle") return () => settle();
          return (...args: unknown[]) => {
            call.calls.push([prop, args]);
            return builder;
          };
        },
      }
    );
    return builder;
  });

  const rpc = jest.fn(async (name: string) => ({ data: null, error: null, ...(opts.rpcs?.[name] ?? {}) }));

  return { client: { from, rpc } as any, from, rpc, recorded };
}
