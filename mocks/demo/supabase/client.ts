// Fake SupabaseClient for demo mode. from() -> generic builder, rpc() -> the
// handler registry, auth -> anon (demo is anon-first), every other surface
// fail-closed. The phase-2 seam casts this to SupabaseClient at the
// backendAuthService factories; keeping the cast there (not here) keeps this
// module free of supabase-js types.
import { DemoStore, getDemoStore } from "../store";
import { demoIo } from "./io";
import { RELATIONS, RelationsMap } from "./relations";
import { createDemoQueryBuilder, DemoResponse, SAFE_PROBES } from "./queryBuilder";
import { RPC_HANDLERS } from "./rpcs/registry";

function failClosedSurface(name: string): unknown {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (typeof prop === "symbol" || SAFE_PROBES.has(String(prop))) return undefined;
        throw new Error(
          `[demo] unmocked supabase surface: ${name}.${String(prop)}. ` +
            "Add a fake in mocks/demo/supabase/client.ts or keep this path out of the demo journey.",
        );
      },
    },
  );
}

// Benign storage fake: the nomination page eagerly generates+uploads share
// card images on every load (useEnsureShareImages). Accepting the upload and
// handing back a demo URL keeps the console clean; nothing is persisted.
// Deliberate exception to fail-closed - scoped to exactly the surface the
// share pipeline touches; everything else on storage still throws.
function createDemoStorage(): unknown {
  const bucketApi = (bucket: string) => ({
    upload: async (path: string, _body: unknown, _opts?: unknown) => ({
      data: { path },
      error: null,
    }),
    getPublicUrl: (path: string) => ({
      data: { publicUrl: `https://demo.invalid/storage/${bucket}/${path}` },
    }),
    remove: async (_paths: string[]) => ({ data: [], error: null }),
    list: async () => ({ data: [], error: null }),
  });
  return new Proxy(
    { from: bucketApi, getBucket: async (name: string) => ({ data: { name }, error: null }) },
    {
      get(target, prop) {
        if (typeof prop === "symbol") return Reflect.get(target, prop);
        if (prop in target) return Reflect.get(target, prop);
        if (SAFE_PROBES.has(String(prop))) return undefined;
        throw new Error(`[demo] unmocked supabase surface: storage.${String(prop)}`);
      },
    },
  );
}

// rpc() returns a thenable like postgrest so .single()/.maybeSingle() chain.
class DemoRpcResult {
  private mode: "many" | "single" | "maybeSingle" = "many";

  constructor(
    private readonly name: string,
    private readonly args: Record<string, unknown>,
    private readonly store: DemoStore,
  ) {}

  single(): this {
    this.mode = "single";
    return this;
  }

  maybeSingle(): this {
    this.mode = "maybeSingle";
    return this;
  }

  /** Passthrough: rpc().select() narrows columns in postgrest; demo returns all. */
  select(): this {
    return this;
  }

  then<TResult1 = DemoResponse, TResult2 = never>(
    onfulfilled?: ((value: DemoResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return demoIo().then(() => this.settle()).then(onfulfilled, onrejected);
  }

  private settle(): Promise<DemoResponse> {
    try {
      const handler = RPC_HANDLERS[this.name];
      if (!handler) {
        throw new Error(
          `[demo] unmocked rpc: ${this.name}. Add a handler in mocks/demo/supabase/rpcs/ ` +
            "and register it, or add it to OUT_OF_DEMO_SCOPE.ts with a reason.",
        );
      }
      let data = handler(this.store, this.args);
      if (this.mode !== "many" && Array.isArray(data)) data = data[0] ?? null;
      const count = Array.isArray(data) ? data.length : null;
      return Promise.resolve({
        data,
        error: null,
        count,
        status: 200,
        statusText: "OK",
      } as DemoResponse);
    } catch (e) {
      return Promise.reject(e);
    }
  }
}

function createDemoRpcResult(
  name: string,
  args: Record<string, unknown>,
  store: DemoStore,
): DemoRpcResult {
  const result = new DemoRpcResult(name, args, store);
  return new Proxy(result, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol") return Reflect.get(target, prop);
      if (prop in target) {
        const v = Reflect.get(target, prop);
        return typeof v === "function" ? v.bind(receiver) : v;
      }
      if (SAFE_PROBES.has(prop)) return undefined;
      throw new Error(`[demo] unmocked rpc-result method: .${prop}() on rpc "${name}"`);
    },
  }) as DemoRpcResult;
}

// Recover the user a demo browser session encoded into its access_token (see
// mocks/demo/boundaries/browserClient.ts encodeDemoToken). deep_login_x/email
// re-validate the OAuth/OTP identity server-side via getBackendSupabaseUser ->
// this getUser, so the token must carry it. Any non-demo token (custom JWT,
// anon) resolves to null - the real product's unauthenticated path.
const DEMO_JWT_PREFIX = "demo-jwt.";
interface DemoTokenUser {
  id: string;
  email: string | null;
  user_metadata: Record<string, unknown>;
  /** Linked provider accounts (a demo X sign-in carries one; see browserClient.ts oauthUser). */
  identities: Array<{ provider: string; id: string; identity_data: Record<string, unknown> }>;
}

function decodeDemoToken(jwt?: string): DemoTokenUser | null {
  if (!jwt) return null;
  const raw = jwt.startsWith("Bearer ") ? jwt.slice(7) : jwt;
  if (!raw.startsWith(DEMO_JWT_PREFIX)) return null;
  try {
    const json = Buffer.from(raw.slice(DEMO_JWT_PREFIX.length), "base64").toString("utf8");
    const p = JSON.parse(json);
    return {
      id: p.sub,
      email: p.email ?? null,
      user_metadata: p.user_metadata ?? {},
      identities: Array.isArray(p.identities) ? p.identities : [],
    };
  } catch {
    return null;
  }
}

/** `auth.admin` with only what a demo path needs; anything else throws, as the rest of `auth` does. */
function failClosedAdmin<T extends object>(base: T): T {
  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop);
      if (SAFE_PROBES.has(prop)) return undefined;
      throw new Error(`[demo] unmocked supabase surface: auth.admin.${prop}. Extend mocks/demo/supabase/client.ts if a demo path truly needs it.`);
    },
  });
}

function createDemoAuth(): unknown {
  const base = {
    // Resolves a demo browser session's encoded token to its user; everything
    // else (custom JWT, anon) is null - the real product's anonymous path.
    getUser: async (jwt?: string) => {
      const u = decodeDemoToken(jwt);
      return { data: { user: u }, error: null };
    },
    getSession: async () => ({ data: { session: null }, error: null }),
    // The auth emails' codes and links (services/auth, `generateLink`): a canned code and link; the
    // sender skips Resend in demo, and the browser's code step accepts any six digits
    // (boundaries/browserClient.ts).
    admin: failClosedAdmin({
      generateLink: async (params: { type: string; email: string }) => ({
        data: {
          properties: { email_otp: "000000", action_link: "http://localhost:3000/", hashed_token: "demo", redirect_to: "", verification_type: params.type },
          user: { email: params.email },
        },
        error: null,
      }),
    }),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === "symbol") return Reflect.get(target, prop);
      if (prop in target) return Reflect.get(target, prop);
      if (SAFE_PROBES.has(prop)) return undefined;
      throw new Error(
        `[demo] unmocked supabase surface: auth.${prop}. Demo is anon-first; ` +
          "extend mocks/demo/supabase/client.ts if a demo path truly needs it.",
      );
    },
  });
}

export interface DemoSupabaseClient {
  from: (table: string) => ReturnType<typeof createDemoQueryBuilder>;
  rpc: (name: string, args?: Record<string, unknown>) => DemoRpcResult;
  auth: {
    getUser: (jwt?: string) => Promise<{ data: { user: null }; error: null }>;
    getSession: () => Promise<{ data: { session: null }; error: null }>;
    admin: { generateLink: (params: { type: string; email: string }) => Promise<{ data: { properties: Record<string, string>; user: object }; error: null }> };
  };
  storage: unknown;
  functions: unknown;
  realtime: unknown;
  channel: (name?: string) => never;
}

export function createDemoSupabaseClient(opts?: {
  store?: DemoStore;
  relations?: RelationsMap;
}): DemoSupabaseClient {
  const store = opts?.store ?? getDemoStore();
  const relations = opts?.relations ?? RELATIONS;
  return {
    from: (table: string) => createDemoQueryBuilder(store, table, relations),
    rpc: (name: string, args?: Record<string, unknown>) =>
      createDemoRpcResult(name, args ?? {}, store),
    auth: createDemoAuth() as DemoSupabaseClient["auth"],
    storage: createDemoStorage(),
    functions: failClosedSurface("functions"),
    realtime: failClosedSurface("realtime"),
    channel: () => {
      throw new Error("[demo] unmocked supabase surface: channel() (realtime)");
    },
  };
}
