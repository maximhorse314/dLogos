// Fake BROWSER supabase client for demo mode - the client-side auth seam,
// swapped into frontendAuthService when NEXT_PUBLIC_DEMO_MODE is set.
//
// Why a separate seam from the server fake: OAuth (X/Google) and email OTP run
// entirely through the browser client's `.auth` surface, which redirects to the
// real auth host / calls the real auth API. The server store never sees them.
// So we fake `.auth` here; the callback pages then call authenticate() -> the
// server /api/v2/auth route (already on the server fake) -> a real demo profile.
//
// Behavior (per product decision "OTP theater + canned OAuth"):
// - signInWithOAuth: no redirect to a real host. Stash a canned provider
//   session and navigate straight to the app's own callback URL, which reads
//   it back via getSession() and runs the normal deep-login flow.
// - the email code is requested from the server (requestEmailSignInCode), whose demo seam
//   sends nothing (mocks/demo/supabase/client.ts admin.generateLink, services/auth/emails.ts).
// - verifyOtp: accept ANY 6-digit code, return a canned email user.
// Everything else on the client (.from/.storage/.rpc) is benign or fail-closed:
// the callbacks' incidental direct reads must not crash, but nothing real is hit.
import { SAFE_PROBES } from "../supabase/queryBuilder";

const SESSION_KEY = "__demoAuthSession";
const DAY_S = 24 * 60 * 60;

interface DemoIdentity {
  provider: string;
  id: string;
  identity_data: Record<string, unknown>;
}
interface DemoUser {
  id: string;
  email: string | null;
  user_metadata: Record<string, unknown>;
  /** The linked provider accounts, as Supabase lists them on a real user. */
  identities?: DemoIdentity[];
  created_at?: string;
  last_sign_in_at?: string;
}
interface DemoSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  token_type: "bearer";
  user: DemoUser;
}

function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function hasWindow(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

// The access_token carries the user identity so the SERVER can recover it:
// authenticateUser() sends this token as the Bearer, and the server's
// getBackendSupabaseUser -> demo auth.getUser() decodes it (see
// mocks/demo/supabase/client.ts). deep_login_x re-validates x_handle/email
// against this, so the two sides must agree - hence the identity travels in
// the token, not a bare id. Prefix is matched verbatim server-side.
export const DEMO_JWT_PREFIX = "demo-jwt.";

function encodeDemoToken(user: DemoUser): string {
  const payload = { sub: user.id, email: user.email, user_metadata: user.user_metadata, identities: user.identities ?? [] };
  const b64 =
    typeof btoa !== "undefined"
      ? btoa(JSON.stringify(payload))
      : Buffer.from(JSON.stringify(payload)).toString("base64");
  return DEMO_JWT_PREFIX + b64;
}

function makeSession(user: DemoUser): DemoSession {
  return {
    access_token: encodeDemoToken(user),
    refresh_token: `demo-refresh-${user.id}`,
    // Far future so frontendAuthService's refresh timer never fires.
    expires_at: Math.floor(Date.now() / 1000) + DAY_S,
    token_type: "bearer",
    user,
  };
}

function storeSession(s: DemoSession): void {
  if (hasWindow()) window.localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}
function readSession(): DemoSession | null {
  if (!hasWindow()) return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as DemoSession) : null;
  } catch {
    return null;
  }
}
function clearSession(): void {
  if (hasWindow()) window.localStorage.removeItem(SESSION_KEY);
}

// Canned identities per provider. Fresh "Demo Fan" rather than impersonating a
// fixture speaker - keeps the deep-auth surfaces clean and the server
// deep_login_* handlers create/return a demo profile from these.
//
// created_at / last_sign_in_at are stamped to "now" because that is the truth:
// a fresh uuid() every call IS a brand-new account. utils/auth.ts::isUserNew
// reads these two fields off the Supabase User object to decide whether the
// OAuth callback appends ?auth=google - leaving them undefined made isUserNew
// silently false (new Date(undefined) is Invalid Date, NaN < 60000 is false)
// for every demo OAuth sign-in, so the callback's new-user branch (and
// anything gated on it, e.g. OnboardingFlow's post-auth trigger) was
// unreachable in demo mode.
// The X account "Continue with X" signs in as. NEXT_PUBLIC_DEMO_X_HANDLE picks one,
// say an invited catalyst's handle so their page can be championed (/c/noraquinn?claim
// with NEXT_PUBLIC_DEMO_X_HANDLE=noraquinn, NEXT_PUBLIC_DEMO_X_NAME="Nora Quinn"; the
// X callback writes the X display name onto the profile, so set the name it has).
// Unset, it is a fresh "demo_fan".
const DEFAULT_DEMO_X_HANDLE = "demo_fan";
function demoXHandle(): string {
  const raw = (process.env.NEXT_PUBLIC_DEMO_X_HANDLE || "").trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(raw) ? raw : DEFAULT_DEMO_X_HANDLE;
}

function oauthUser(provider: "twitter" | "google"): DemoUser {
  const id = uuid();
  const now = new Date().toISOString();
  if (provider === "twitter") {
    const handle = demoXHandle();
    const isDefault = handle === DEFAULT_DEMO_X_HANDLE;
    // Stable per handle, like a real X account id.
    const xUserId = `demo-x-${handle}`;
    return {
      id,
      // One email per X account, as X gives: two demo accounts never share one.
      email: isDefault ? "demo.fan@dlogos-demo.test" : `${handle}@dlogos-demo.test`,
      created_at: now,
      last_sign_in_at: now,
      user_metadata: {
        user_name: handle,
        preferred_username: handle,
        name: (process.env.NEXT_PUBLIC_DEMO_X_NAME || "").trim() || (isDefault ? "Demo Fan" : handle),
        avatar_url: null, // null => the callback skips the X-avatar download path
      },
      // Supabase lists the linked X account here. The catalyst claim reads it
      // (lib/catalysts/xIdentity.ts), never user_metadata, which the person can edit.
      identities: [
        {
          provider: "twitter",
          id: xUserId,
          identity_data: { user_name: handle, preferred_username: handle, provider_id: xUserId, sub: xUserId },
        },
      ],
    };
  }
  return {
    id,
    email: "demo.fan@dlogos-demo.test",
    created_at: now,
    last_sign_in_at: now,
    user_metadata: { name: "Demo Fan", full_name: "Demo Fan", avatar_url: null },
  };
}

// Tracks the first verifyOtp() per email so a second sign-in with the same
// address is a RETURNING user (created_at stays put, only last_sign_in_at
// moves), not a fresh account every time - see the comment on oauthUser()
// above for why isUserNew() needs both fields stamped to begin with.
//
// In localStorage rather than a module-level Map: a Next dev-server reload
// (or the owner just refreshing the tab) re-evaluates this module and would
// otherwise wipe the map, making every "returning" sign-in look new again.
// POST /api/dev/reset does not need to touch this - it resets the SERVER
// fake's store, this is a browser-side record, and a fresh browser profile
// (or clearing site data) clears it the same way __demoAuthSession does.
const OTP_FIRST_SEEN_KEY = "__demoOtpFirstSeenByEmail";

function otpFirstSeenAt(email: string): string {
  const now = new Date().toISOString();
  if (!hasWindow()) return now;
  let seen: Record<string, string> = {};
  try {
    seen = JSON.parse(window.localStorage.getItem(OTP_FIRST_SEEN_KEY) || "{}");
  } catch {
    seen = {};
  }
  const createdAt = seen[email] ?? now;
  seen[email] = createdAt;
  window.localStorage.setItem(OTP_FIRST_SEEN_KEY, JSON.stringify(seen));
  return createdAt;
}

const okResult = { data: [] as unknown[], error: null };

// Benign query/storage surfaces: the X callback does an incidental
// from("profiles").select().or() and a storage avatar check. Return empty so
// they no-op instead of throwing against the dummy demo host.
function benignFrom(): unknown {
  const chain: Record<string, unknown> = {};
  const methods = [
    "select", "insert", "update", "upsert", "delete", "eq", "neq", "or", "in",
    "is", "ilike", "like", "gt", "gte", "lt", "lte", "not", "match", "order",
    "range", "limit", "single", "maybeSingle", "abortSignal",
  ];
  for (const m of methods) chain[m] = () => chain;
  (chain as { then: unknown }).then = (resolve: (v: typeof okResult) => unknown) =>
    resolve(okResult);
  return chain;
}

function benignStorage(): unknown {
  return {
    from: () => ({
      list: async () => ({ data: [], error: null }),
      upload: async () => ({ data: { path: "" }, error: null }),
      remove: async () => ({ data: [], error: null }),
      getPublicUrl: (p: string) => ({ data: { publicUrl: `https://demo.invalid/${p}` } }),
    }),
  };
}

function createDemoAuth(): unknown {
  const auth = {
    async signInWithOAuth(params: {
      provider: "twitter" | "google";
      options?: { redirectTo?: string };
    }) {
      const user = oauthUser(params.provider);
      storeSession(makeSession(user));
      const url = params.options?.redirectTo || `${window.location.origin}/`;
      // Simulate the OAuth round trip: go straight to our own callback, which
      // reads the session we just stashed and runs the real deep-login flow.
      window.location.href = url;
      return { data: { provider: params.provider, url }, error: null };
    },

    async verifyOtp(params: { email: string; token: string; type: string }) {
      // OTP theater: any 6-digit code passes.
      if (!/^\d{6}$/.test(params.token || "")) {
        return { data: { user: null, session: null }, error: { message: "Enter the 6-digit code" } };
      }
      const user: DemoUser = {
        id: uuid(),
        email: params.email,
        created_at: otpFirstSeenAt(params.email),
        last_sign_in_at: new Date().toISOString(),
        user_metadata: {},
      };
      const session = makeSession(user);
      storeSession(session);
      return { data: { user, session }, error: null };
    },

    async getSession() {
      return { data: { session: readSession() }, error: null };
    },
    async getUser() {
      const s = readSession();
      return { data: { user: s?.user ?? null }, error: null };
    },
    async refreshSession() {
      return { data: { session: readSession() }, error: null };
    },
    async signOut() {
      clearSession();
      return { error: null };
    },
    onAuthStateChange(_cb: unknown) {
      // The demo flow dispatches its own auth-state-changed events; no-op here.
      return { data: { subscription: { unsubscribe() {} } } };
    },
  };

  return new Proxy(auth, {
    get(target, prop) {
      if (typeof prop === "symbol") return Reflect.get(target, prop);
      if (prop in target) return Reflect.get(target, prop);
      if (SAFE_PROBES.has(String(prop))) return undefined;
      throw new Error(
        `[demo] unmocked browser auth: .${String(prop)} - add it in mocks/demo/boundaries/browserClient.ts`,
      );
    },
  });
}

// A no-op realtime channel. useNotifications() (and anything else that
// subscribes for live updates) calls this unconditionally the moment a demo
// user is signed in — it is TopNavbar chrome, not a feature anyone opts into,
// so a throw here would crash every signed-in demo session at the app shell
// rather than at the boundary someone is actually testing. Demo mode has no
// realtime transport (SAFE_PROBES / benignFrom are the same "swallow, don't
// wire up" shape for the other benign surfaces), so `.subscribe()` never
// calls back and `removeChannel` is a no-op cleanup.
function benignChannel(): unknown {
  const chain: Record<string, unknown> = {};
  chain.on = () => chain;
  chain.subscribe = (cb?: (status: string) => void) => {
    cb?.("SUBSCRIBED");
    return chain;
  };
  chain.unsubscribe = async () => ({ error: null });
  return chain;
}

export function createDemoBrowserClient(): unknown {
  return {
    auth: createDemoAuth(),
    from: () => benignFrom(),
    storage: benignStorage(),
    rpc: () => {
      throw new Error("[demo] browser rpc is unmocked - route it through an API endpoint");
    },
    channel: () => benignChannel(),
    removeChannel: () => undefined,
  };
}
