import type { SupabaseClient } from "@supabase/supabase-js";
import { isDemoMode } from "@/mocks/demo/flags";
import { AppError } from "@/lib/errors";

/**
 * supabase-js, required on first use: `services/profiles` and `services/votes` reach this module from
 * many pages' server graphs (through `profilePhotoService`), and a cold instance would otherwise
 * evaluate the SDK before its first render for clients those pages never build.
 */
const createClient = ((...args: Parameters<typeof import("@supabase/supabase-js").createClient>) =>
  (require("@supabase/supabase-js") as typeof import("@supabase/supabase-js")).createClient(...args)) as typeof import("@supabase/supabase-js").createClient;

/** The demo store's client, required only in demo mode (its fixtures stay out of a live server's boot). */
const demoClient = (): SupabaseClient =>
  (require("@/mocks/demo/appClient") as typeof import("@/mocks/demo/appClient")).getSeededDemoClient() as unknown as SupabaseClient;

// Singleton instances for backend usage
let anonClientInstance: SupabaseClient | null = null;
let serviceRoleClientInstance: SupabaseClient | null = null;
let serviceRoleReadClientInstance: SupabaseClient | null = null;
const authClientInstances: Map<string, SupabaseClient> = new Map();

/** A server request as these helpers read it: only its `Authorization` header. */
export type AuthorizedRequest = { headers?: { authorization?: string } };

/**
 * How long a server-side PostgREST request (a table read or an RPC) may run before it is aborted.
 * supabase-js answers the abort as `{ error }` (`TimeoutError: …`), so a stalled read lands in
 * its loader's fallback instead of holding the page for the whole stall (measured on a preview:
 * single reads stalled 7–29 s). Storage and Auth requests are not capped: an upload or a sign-in
 * may take longer and is never a page read.
 */
export const POSTGREST_TIMEOUT_MS = 3000;

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  return input instanceof URL ? input.href : input.url;
}

/**
 * `fetch` with a deadline on PostgREST requests, merged with the caller's own signal
 * (`.abortSignal()`). Not during `next build`: a deploy's prerender is not a visitor, and an error
 * thrown inside `use cache` there fails the build (measured: a slow staging episodes read did).
 */
export function withPostgrestTimeout(ms: number): typeof fetch {
  return (input, init) => {
    // The global is read per call: Next patches it, and tests replace it.
    const building = process.env.NEXT_PHASE === "phase-production-build";
    if (building || !requestUrl(input).includes("/rest/v1/")) return fetch(input, init);
    const deadline = AbortSignal.timeout(ms);
    const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    return fetch(input, { ...init, signal });
  };
}

const timedFetch = withPostgrestTimeout(POSTGREST_TIMEOUT_MS);

/**
 * Gets or creates a Supabase client singleton for backend usage
 * @param options Client configuration options
 * @returns Singleton Supabase client instance
 */
function getBackendSupabaseClientSingleton(options: {
  authorizationHeader?: string;
  forceNew?: boolean;
}): SupabaseClient {
  // THE demo seam: every server-side supabase consumer (gSSP, API routes,
  // services) flows through these factories, so this one guard puts the whole
  // server data plane on the in-memory fake. See docs/features/demo-mode/architecture.md.
  if (isDemoMode()) return demoClient();

  const { authorizationHeader, forceNew = false } = options;
  
  // For anonymous client (no auth)
  if (!authorizationHeader) {
    if (!anonClientInstance || forceNew) {
      anonClientInstance = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { global: { fetch: timedFetch } }
      );
    }
    return anonClientInstance;
  }
  
  // For authorized clients, use a Map keyed by the authorization header
  if (!authClientInstances.has(authorizationHeader) || forceNew) {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: {
          headers: {
            Authorization: authorizationHeader,
          },
          fetch: timedFetch,
        },
      }
    );
    authClientInstances.set(authorizationHeader, client);
  }
  
  return authClientInstances.get(authorizationHeader)!;
}

/**
 * Creates or reuses a Supabase client for backend API routes
 * @param req Optional request to read the authorization header from
 * @param forceNew Force creation of a new client instance instead of reusing
 * @returns Supabase client instance
 */
export function createBackendSupabaseClient(req?: AuthorizedRequest, forceNew = false): SupabaseClient {
  const authorizationHeader = req?.headers?.authorization;
  return getBackendSupabaseClientSingleton({ 
    authorizationHeader: authorizationHeader as string,
    forceNew
  });
}

/**
 * Creates or reuses a Supabase client for backend with explicit authorization token
 * @param token JWT token to use for authorization
 * @param forceNew Force creation of a new client instance instead of reusing
 * @returns Supabase client instance
 */
export function createBackendSupabaseClientWithToken(token?: string, forceNew = false): SupabaseClient {
  const authorizationHeader = token ? `Bearer ${token}` : undefined;
  return getBackendSupabaseClientSingleton({ 
    authorizationHeader,
    forceNew
  });
}

/**
 * Creates a Supabase client with service role key for backend operations
 * IMPORTANT: This should ONLY be used server-side, never on the client
 *
 * No PostgREST deadline (`POSTGREST_TIMEOUT_MS`): this client carries the pledge engine's money
 * RPCs and webhooks and the Admin Hub's writes and slow admin RPCs, where an abort after the
 * server committed is worse than a wait. Page reads use `createBackendServiceRoleReadClient`.
 * @param forceNew Force creation of a new client instance instead of reusing
 * @returns Supabase client instance with admin privileges
 */
export function createBackendServiceRoleClient(forceNew = false): SupabaseClient {
  // Demo seam: service-role writes hit the same in-memory store. RLS does not
  // exist in the fake, so sharing one client with the anon path is correct.
  if (isDemoMode()) return demoClient();

  if (!serviceRoleClientInstance || forceNew) {
    // Ensure this is only used on the server
    if (typeof window !== "undefined") {
      throw new Error("Service role client cannot be used on the client side");
    }
    
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is not defined");
    }
    
    serviceRoleClientInstance = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );
  }
  return serviceRoleClientInstance;
}

/**
 * The service-role client for page reads (loaders, a step's reads): the same key, with the
 * PostgREST deadline the anon client has, so a stalled read degrades to its empty state.
 */
export function createBackendServiceRoleReadClient(): SupabaseClient {
  if (isDemoMode()) return demoClient();
  if (!serviceRoleReadClientInstance) {
    if (typeof window !== "undefined") {
      throw new Error("Service role client cannot be used on the client side");
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is not defined");
    }
    serviceRoleReadClientInstance = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      global: { fetch: timedFetch },
    });
  }
  return serviceRoleReadClientInstance;
}

/**
 * Supabase Auth's admin API on the server, for the auth emails (services/auth): the service-role
 * client's `auth.admin` only (`generateLink`: Supabase mints the code, we send it). Never a table
 * client: the flows query with Drizzle.
 */
export function backendSupabaseAdminAuth(): SupabaseClient["auth"]["admin"] {
  return createBackendServiceRoleClient().auth.admin;
}

/**
 * Whether Supabase Auth could not answer: a 5xx, or no response at all (`AuthRetryableFetchError`,
 * status 0). Only a 4xx means the token is not a user's; an outage answered as "sign in" told
 * signed-in fans to sign in while Auth was down (2026-10-29).
 */
export const isAuthOutage = (error: { status?: number; name?: string } | null): boolean =>
  Boolean(error && ((error.status ?? 0) >= 500 || error.name === "AuthRetryableFetchError"));

/** Throws `internal` ("try again") when Supabase Auth could not answer (`isAuthOutage`). */
export function throwOnAuthOutage(error: { status?: number; name?: string } | null): void {
  if (isAuthOutage(error)) throw new AppError("internal", { cause: error });
}

/** The Supabase user a browser's access token belongs to, verified by Supabase; null when it is not one, `internal` when Auth is down. */
export async function verifySupabaseAccessToken(token: string): Promise<{ id: string; email?: string | null; user_metadata?: Record<string, unknown>; identities?: { provider?: string | null; id?: string | null; identity_data?: Record<string, unknown> | null }[] | null } | null> {
  const { data, error } = await createBackendSupabaseClient().auth.getUser(token);
  throwOnAuthOutage(error);
  return error || !data.user ? null : data.user;
}

/**
 * Gets the authenticated user from Supabase for backend operations
 * @param req The request whose authorization header names the user
 * @returns User object or null
 */
export async function getBackendSupabaseUser(req?: AuthorizedRequest) {
  const authHeader = req?.headers?.authorization;

  // Extract token from Bearer header
  const token = authHeader?.startsWith("Bearer ")
    ? authHeader.substring(7)
    : authHeader;

  console.log("[getBackendSupabaseUser] Has auth header:", !!authHeader);
  console.log("[getBackendSupabaseUser] Token length:", token?.length || 0);

  const supabase = createBackendSupabaseClient(req);

  // Pass token directly to getUser for proper validation
  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error) {
    console.error("Error getting user:", error);
    return null;
  }

  console.log("[getBackendSupabaseUser] User email:", user?.email);
  return user;
}

/**
 * Gets the authenticated user from Supabase using a token for backend operations
 * @param token JWT token to use for authorization
 * @returns User object or null
 */
export async function getBackendSupabaseUserByToken(token?: string) {
  const supabase = createBackendSupabaseClientWithToken(token);
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error) {
    console.error("Error getting user with token:", error);
    return null;
  }
  
  return user;
}

/**
 * Gets the authenticated session from Supabase for backend operations
 * @param authorization Authorization header string (Bearer token)
 * @returns Session object or null
 */
export async function getBackendSupabaseSession(authorization?: string) {
  if (!authorization) return null;
  
  // Extract token if it's in Bearer format
  const token = authorization.startsWith("Bearer ") 
    ? authorization.substring(7) 
    : authorization;
    
  const supabase = createBackendSupabaseClientWithToken(token);
  const { data: { session }, error } = await supabase.auth.getSession();
  
  if (error) {
    console.error("Error getting session:", error);
    return null;
  }
  
  return session;
}
